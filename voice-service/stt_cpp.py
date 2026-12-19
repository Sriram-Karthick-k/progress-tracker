"""Speech to text with whisper.cpp on a Vulkan GPU: AMD and Intel cards, which CTranslate2 (faster-whisper) cannot use.

whisper.cpp's own HTTP server (`whisper-server`) is started as a child process on a free loopback port. It loads the model
once and is asked for one phrase at a time. Its answer (word timings and probabilities, and each segment's log-probability and
no-speech score) goes through the same filters as the faster-whisper engine (stt.phrase_result), so the rest of the service
cannot tell the two apart. The server runs a large model on the GPU about as fast as small.en runs on the CPU.

It must really be on the GPU: when whisper.cpp finds no Vulkan device it runs on the CPU without saying so, which is far too
slow for a large model. So load() checks the server's log for the Vulkan backend and raises when it is not there; the service
then carries on with the CPU engine (main.Service.load_all). The same happens when the server cannot start, e.g. a model too
big for the video memory.

Set up in voice-service/README.md ("AMD and Intel GPUs"); engine.json names the server and the model (key `sttCpp`).
"""
from __future__ import annotations

import atexit
import io
import json
import os
import re
import socket
import subprocess
import threading
import time
import urllib.error
import urllib.request
import uuid
import wave
from pathlib import Path
from types import SimpleNamespace
from typing import Sequence

import numpy as np

from stt import MIN_WORD_MS, ROOT, filter_segments, phrase_result, prompt_for, usable

HOST = "127.0.0.1"
START_TIMEOUT_S = 180  # loading a model into video memory, and the first run compiling the GPU programs
DECODE_BASE_S = 20  # a phrase may take this long plus twice its own length before the server is given up on
JOB_KILL_ON_CLOSE = 0x2000

# What is asked of the server for every phrase. The same choices as the faster-whisper engine: English, greedy, one
# temperature and no retries (a retry at a higher temperature is how Whisper makes text up), and no language guessing.
REQUEST = {
    "response_format": "verbose_json",
    "language": "en",
    "temperature": "0.0",
    "temperature_inc": "0.0",
    "beam_size": "1",
    "max_len": "1000",  # the server wraps segments at 60 characters unless this is set, and cuts words in two
    "no_language_probabilities": "true",
}


# ---- talking to the server ---------------------------------------------------------------------------------------

def wav_bytes(audio: np.ndarray) -> bytes:
    """16 kHz mono 16-bit WAV of float audio in -1..1."""
    pcm = (np.clip(audio, -1.0, 1.0) * 32767.0).astype("<i2")
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(16000)
        w.writeframes(pcm.tobytes())
    return buf.getvalue()


def multipart(fields: dict[str, str], file_name: str, file_bytes: bytes) -> tuple[bytes, str]:
    boundary = uuid.uuid4().hex
    parts: list[bytes] = []
    for name, value in fields.items():
        parts.append(f'--{boundary}\r\nContent-Disposition: form-data; name="{name}"\r\n\r\n{value}\r\n'.encode("utf-8"))
    parts.append(f'--{boundary}\r\nContent-Disposition: form-data; name="file"; filename="{file_name}"\r\nContent-Type: audio/wav\r\n\r\n'.encode("utf-8"))
    parts.append(file_bytes)
    parts.append(f"\r\n--{boundary}--\r\n".encode("utf-8"))
    return b"".join(parts), f"multipart/form-data; boundary={boundary}"


def spread_collapsed(words: list[dict]) -> None:
    """Gives words that were all stamped with one moment a time each, in place.

    After a pause whisper.cpp stamps the first words of a segment with the same time ("An idempotent consumer can", all at
    6.16 s). They were said, the time was just not measured, but stt.drop_invented takes a run of four words that last no
    time for words that were made up and drops them. So a run like that is spread over the gap up to the next word that has a
    time, and never earlier than the word before it ends. A run at the very end is left alone: that is how made-up words past
    the end of the speech look, and dropping those is what drop_invented is for.
    """
    short = MIN_WORD_MS / 1000
    i, n = 0, len(words)
    while i < n:
        j = i
        while j < n and words[j]["end"] - words[j]["start"] < short:
            j += 1
        if j == i:
            i += 1
            continue
        if j < n and words[j]["start"] > words[i]["start"]:  # a word with a time of its own follows the run
            count = j - i
            before = words[i - 1]["end"] if i else 0.0
            hi = words[j]["start"]
            lo = max(before, min(words[i]["start"], hi - short * 1.25 * count))
            step = (hi - lo) / count
            for k in range(count):
                words[i + k]["start"] = lo + k * step
                words[i + k]["end"] = lo + (k + 1) * step
        i = max(j, i + 1)


def words_of(tokens: Sequence[dict]) -> list[SimpleNamespace]:
    """whisper.cpp lists tokens (word pieces); a piece that starts with a space starts a new word, the others continue one."""
    words: list[dict] = []
    for t in tokens:
        raw = str(t.get("word", ""))
        if not raw:
            continue
        start = float(t.get("start") if t.get("start") is not None else (words[-1]["end"] if words else 0.0))
        end = float(t.get("end") if t.get("end") is not None else start)
        p = float(t.get("probability", 0.0))
        if not words or raw[0].isspace():
            words.append({"word": raw, "start": start, "end": end, "ps": [p]})
        else:
            last = words[-1]
            last["word"] += raw
            last["end"] = max(last["end"], end)
            last["ps"].append(p)
    spread_collapsed(words)
    return [SimpleNamespace(word=w["word"], start=w["start"], end=w["end"], probability=sum(w["ps"]) / len(w["ps"])) for w in words]


def segments_of(answer: dict) -> list[SimpleNamespace]:
    """The server's verbose_json as the segments stt.filter_segments and stt.phrase_result expect."""
    return [
        SimpleNamespace(
            text=str(s.get("text", "")),
            avg_logprob=float(s.get("avg_logprob", 0.0)),
            no_speech_prob=float(s.get("no_speech_prob", 0.0)),
            words=words_of(s.get("words") or []),
        )
        for s in answer.get("segments") or []
    ]


# ---- the child process: it must never outlive the service --------------------------------------------------------

_job = None  # the Windows job object that kills the server with this process; kept for as long as this process lives


def _bind_lifetime(proc: subprocess.Popen) -> None:
    """Puts the server in a job that is closed when this process ends, however it ends (Windows kills what is in it)."""
    global _job
    if os.name != "nt":
        return
    try:
        import ctypes
        from ctypes import wintypes

        k32 = ctypes.WinDLL("kernel32", use_last_error=True)
        k32.CreateJobObjectW.restype = wintypes.HANDLE
        k32.CreateJobObjectW.argtypes = [ctypes.c_void_p, wintypes.LPCWSTR]
        k32.SetInformationJobObject.argtypes = [wintypes.HANDLE, ctypes.c_int, ctypes.c_void_p, wintypes.DWORD]
        k32.AssignProcessToJobObject.argtypes = [wintypes.HANDLE, wintypes.HANDLE]

        class Basic(ctypes.Structure):
            _fields_ = [
                ("PerProcessUserTimeLimit", ctypes.c_int64), ("PerJobUserTimeLimit", ctypes.c_int64), ("LimitFlags", wintypes.DWORD),
                ("MinimumWorkingSetSize", ctypes.c_size_t), ("MaximumWorkingSetSize", ctypes.c_size_t), ("ActiveProcessLimit", wintypes.DWORD),
                ("Affinity", ctypes.c_size_t), ("PriorityClass", wintypes.DWORD), ("SchedulingClass", wintypes.DWORD),
            ]

        class Io(ctypes.Structure):
            _fields_ = [(n, ctypes.c_uint64) for n in ("ReadOps", "WriteOps", "OtherOps", "ReadBytes", "WriteBytes", "OtherBytes")]

        class Extended(ctypes.Structure):
            _fields_ = [
                ("Basic", Basic), ("Io", Io), ("ProcessMemoryLimit", ctypes.c_size_t), ("JobMemoryLimit", ctypes.c_size_t),
                ("PeakProcessMemoryUsed", ctypes.c_size_t), ("PeakJobMemoryUsed", ctypes.c_size_t),
            ]

        if _job is None:
            job = k32.CreateJobObjectW(None, None)
            info = Extended()
            info.Basic.LimitFlags = JOB_KILL_ON_CLOSE
            if not job or not k32.SetInformationJobObject(job, 9, ctypes.byref(info), ctypes.sizeof(info)):  # 9 = extended limits
                return
            _job = job
        k32.AssignProcessToJobObject(_job, wintypes.HANDLE(int(proc._handle)))  # type: ignore[attr-defined]
    except Exception:
        pass  # atexit still stops it on a normal exit


def _free_port() -> int:
    with socket.socket() as s:
        s.bind((HOST, 0))
        return s.getsockname()[1]


_direct = urllib.request.build_opener(urllib.request.ProxyHandler({}))  # a proxy setting must never see these requests


class WhisperCppTranscriber:
    """The same interface as stt.Transcriber, backed by whisper-server on the GPU."""

    device = "vulkan"

    def __init__(self, server: Path, model: Path, threads: int = 4) -> None:
        self.server = Path(server)
        self.model = Path(model)
        name = re.sub(r"^ggml-", "", self.model.stem)  # ggml-large-v3-turbo-q5_0.bin -> large-v3-turbo-q5_0
        quant = re.search(r"(q\d_[0-9a-z_]+)$", name)
        self.model_name = name
        self.compute_type = quant.group(1) if quant else "f16"
        self.threads = threads
        self.loaded = False
        self.gpu_error: str | None = None
        self.gpu_name: str | None = None
        self._proc: subprocess.Popen | None = None
        self._port = 0
        self._lock = threading.Lock()
        atexit.register(self.close)

    # ---- process ----

    @property
    def _log_path(self) -> Path:
        return self.server.parent / "server.log"

    def _log_text(self) -> str:
        try:
            return self._log_path.read_text(encoding="utf-8", errors="replace")
        except OSError:
            return ""

    def _tail(self) -> str:
        lines = [ln.strip() for ln in self._log_text().splitlines() if ln.strip()]
        return " | ".join(lines[-3:])[:300]

    def _healthy(self) -> bool:
        try:
            with _direct.open(f"http://{HOST}:{self._port}/health", timeout=2) as r:
                return r.status == 200
        except (urllib.error.URLError, OSError, ValueError):
            return False

    def _start(self) -> None:
        self.close()
        self._port = _free_port()
        cmd = [str(self.server), "-m", str(self.model), "--host", HOST, "--port", str(self._port), "-t", str(self.threads), "-l", "en"]
        with open(self._log_path, "wb") as log:
            self._proc = subprocess.Popen(
                cmd, cwd=str(self.server.parent), stdin=subprocess.DEVNULL, stdout=log, stderr=subprocess.STDOUT,
                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
            )
        _bind_lifetime(self._proc)
        deadline = time.time() + START_TIMEOUT_S
        while not self._healthy():
            code = self._proc.poll()
            if code is not None:
                raise RuntimeError(f"whisper-server stopped (exit {code}): {self._tail()}")
            if time.time() > deadline:
                self.close()
                raise RuntimeError("whisper-server did not become ready in time")
            time.sleep(0.25)
        log_text = self._log_text()
        if not re.search(r"using Vulkan\d* backend", log_text):
            self.close()
            raise RuntimeError("whisper.cpp found no Vulkan GPU, so it would run on the CPU")
        found = re.search(r"ggml_vulkan: \d+ = ([^|\n]+)", log_text)
        self.gpu_name = found.group(1).strip() if found else None
        self._post(np.zeros(16000, dtype=np.float32), "", START_TIMEOUT_S)  # the first run compiles the GPU programs: do it here

    def load(self) -> None:
        if not self.server.is_file() or not self.model.is_file():
            raise RuntimeError("whisper-server or its model is missing")
        with self._lock:
            self._start()
        self.loaded = True

    def close(self) -> None:
        proc, self._proc = self._proc, None
        if proc is None or proc.poll() is not None:
            return
        proc.terminate()
        try:
            proc.wait(timeout=3)
        except subprocess.TimeoutExpired:
            proc.kill()

    # ---- one phrase ----

    def _post(self, audio: np.ndarray, prompt: str, timeout: float) -> dict:
        fields = dict(REQUEST)
        if prompt:
            fields["prompt"] = prompt
        body, ctype = multipart(fields, "phrase.wav", wav_bytes(audio))
        req = urllib.request.Request(f"http://{HOST}:{self._port}/inference", data=body, headers={"Content-Type": ctype}, method="POST")
        with _direct.open(req, timeout=timeout) as r:
            return json.loads(r.read().decode("utf-8", "replace"))

    def _decode(self, audio: np.ndarray, prompt: str) -> dict:
        timeout = DECODE_BASE_S + 2 * len(audio) / 16000
        with self._lock:
            if self._proc is None or self._proc.poll() is not None:
                self._start()  # it died: one fresh server, and the phrase is asked again below
            try:
                return self._post(audio, prompt, timeout)
            except (urllib.error.URLError, OSError, ValueError) as e:
                self.close()  # a runaway decode, or a server that is gone: the next phrase starts a fresh one
                raise RuntimeError(f"The speech engine did not answer ({type(e).__name__}).") from e

    def transcribe(self, audio: np.ndarray, hints: Sequence[str] = (), t_offset_ms: int = 0):
        """Text and word timings for one phrase of 16 kHz float32 audio, or None when nothing trustworthy was said."""
        if not self.loaded:
            raise RuntimeError("The speech model is not loaded yet.")
        if not usable(audio):
            return None
        audio_ms = int(len(audio) * 1000 / 16000)
        t0 = time.perf_counter()
        answer = self._decode(audio, prompt_for(hints))
        segs = filter_segments(segments_of(answer))
        return phrase_result(segs, audio_ms, t_offset_ms, int((time.perf_counter() - t0) * 1000))


def from_config(cfg: dict, *, cuda: bool, threads: int = 4) -> WhisperCppTranscriber | None:
    """The GPU engine when engine.json names a whisper-server and a model that are both on disk and there is no NVIDIA GPU.

    With an NVIDIA GPU the faster-whisper engine uses CUDA, which is the better of the two there, so this one is left out.
    """
    spec = cfg.get("sttCpp")
    if cuda or not isinstance(spec, dict):
        return None
    server, model = ROOT / str(spec.get("server", "")), ROOT / str(spec.get("model", ""))
    if not server.is_file() or not model.is_file():
        return None
    return WhisperCppTranscriber(server, model, threads)
