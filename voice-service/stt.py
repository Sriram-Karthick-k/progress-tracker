"""Speech to text with faster-whisper (CTranslate2): on an NVIDIA GPU (CUDA) when there is one, else on the CPU.

One decode runs at a time (the CPU cannot do two), later phrases wait in a queue, and the page is told when the queue
gets long. Whisper is known to invent text on silence and noise, so every phrase is filtered by its own confidence
numbers and dropped when it does not pass (research.md R3).
"""
from __future__ import annotations

import os
import threading
import time
from concurrent.futures import Future, ThreadPoolExecutor
from dataclasses import dataclass, field
from pathlib import Path
from typing import Callable, Iterable, Sequence

import numpy as np

os.environ.setdefault("HF_HUB_DISABLE_SYMLINKS_WARNING", "1")

ROOT = Path(__file__).resolve().parent
MODELS_DIR = ROOT / "models"

LOGPROB_MIN = -1.0  # Whisper's own default: a segment less likely than this is not trusted
NO_SPEECH_MAX = 0.6  # above this the segment is probably silence or noise, however sure the text sounds
MEAN_WORD_P_MIN = 0.2  # a phrase whose words are all this unlikely is a hallucination (it said "Okay." on pure noise)
MIN_AUDIO_SEC = 0.3
MIN_RMS = 0.002  # digital silence is not sent to the model at all
BUSY_QUEUE = 2  # tell the page "catching up" when more than this many phrases are waiting

# An initial prompt written in a disfluent style nudges Whisper to keep "um" and "uh" instead of cleaning them up.
DISFLUENT_PROMPT = "Um, so, uh, I think we could, you know, use a hash map here. Yeah, okay, let me think."


@dataclass
class PhraseResult:
    text: str
    words: list[dict] = field(default_factory=list)  # [{w, s, e, p}] times in ms (plus the offset given to transcribe)
    decode_ms: int = 0
    avg_logprob: float = 0.0
    no_speech_prob: float = 0.0


def filter_segments(segments: Iterable) -> list:
    """Keep the segments Whisper is sure about; drop unsure ones and likely silence."""
    kept = []
    for s in segments:
        if s.avg_logprob < LOGPROB_MIN:
            continue
        if s.no_speech_prob > NO_SPEECH_MAX:
            continue  # the disfluent prompt can make Whisper confidently invent a word on noise; its no-speech score still gives it away
        kept.append(s)
    return kept


def cuda_available() -> bool:
    """True when CTranslate2 can see an NVIDIA GPU. AMD and Intel graphics cards are not supported by CTranslate2."""
    try:
        import ctranslate2

        return ctranslate2.get_cuda_device_count() > 0
    except Exception:
        return False


class Transcriber:
    """`device` is "auto" (a CUDA GPU when there is one, else the CPU), "cuda" or "cpu"."""

    def __init__(
        self,
        model_name: str = "small.en",
        compute_type: str = "int8",
        threads: int = 4,
        device: str = "auto",
        models_dir: Path | None = None,
    ) -> None:
        self.model_name = model_name
        self.compute_type = compute_type
        self.threads = threads
        self.device = device
        self.models_dir = Path(models_dir) if models_dir else MODELS_DIR
        self.loaded = False
        self.gpu_error: str | None = None  # why the GPU was not used when one was found
        self._model = None

    def _build(self, device: str, compute_type: str):
        from faster_whisper import WhisperModel

        kw = dict(device=device, compute_type=compute_type, cpu_threads=self.threads, download_root=str(self.models_dir))
        try:
            model = WhisperModel(self.model_name, local_files_only=True, **kw)  # normal runs never touch the network
        except Exception:
            model = WhisperModel(self.model_name, **kw)  # first run on a developer copy: download once
        model.transcribe(np.zeros(16000, dtype=np.float32), language="en", beam_size=1)  # warm up the first decode (a GPU with a missing library fails here)
        return model

    def load(self) -> None:
        if self.device == "cuda" or (self.device == "auto" and cuda_available()):
            try:
                self._model = self._build("cuda", "float16")
                self.device, self.compute_type = "cuda", "float16"
                self.loaded = True
                return
            except Exception as e:  # a missing CUDA library, too little video memory: the CPU always works
                self.gpu_error = str(e)[:200]
        self.device = "cpu"
        if self.compute_type == "float16":
            self.compute_type = "int8"
        self._model = self._build("cpu", self.compute_type)
        self.loaded = True

    def transcribe(self, audio: np.ndarray, hints: Sequence[str] = (), t_offset_ms: int = 0) -> PhraseResult | None:
        """Text and word timings for one phrase of 16 kHz float32 audio, or None when nothing trustworthy was said."""
        if self._model is None:
            raise RuntimeError("The speech model is not loaded yet.")
        if len(audio) < MIN_AUDIO_SEC * 16000 or float(np.sqrt(np.mean(audio * audio))) < MIN_RMS:
            return None
        hint_words = [h.strip() for h in hints if h and h.strip()]
        prompt = DISFLUENT_PROMPT + (" " + ", ".join(hint_words) + "." if hint_words else "")
        t0 = time.perf_counter()
        segments, _info = self._model.transcribe(
            audio,
            language="en",
            beam_size=1,
            temperature=0.0,
            condition_on_previous_text=False,
            vad_filter=False,
            word_timestamps=True,
            initial_prompt=prompt,
            hotwords=" ".join(hint_words) or None,
        )
        segs = filter_segments(list(segments))  # the generator runs the decode here
        decode_ms = int((time.perf_counter() - t0) * 1000)
        text = " ".join(s.text.strip() for s in segs).strip()
        if not text:
            return None
        words = []
        for s in segs:
            for w in getattr(s, "words", None) or []:
                token = w.word.strip()
                if token:
                    words.append(
                        {
                            "w": token,
                            "s": int(w.start * 1000) + t_offset_ms,
                            "e": int(w.end * 1000) + t_offset_ms,
                            "p": round(max(0.0, min(1.0, float(w.probability))), 3),
                        }
                    )
        if words and sum(w["p"] for w in words) / len(words) < MEAN_WORD_P_MIN:
            return None
        return PhraseResult(
            text=text,
            words=words,
            decode_ms=decode_ms,
            avg_logprob=float(np.mean([s.avg_logprob for s in segs])),
            no_speech_prob=float(np.mean([s.no_speech_prob for s in segs])),
        )


class SerialDecoder:
    """Runs decodes one at a time on a background thread and counts how many are waiting."""

    def __init__(self, transcriber, on_busy: Callable[[int], None] | None = None) -> None:
        self._t = transcriber
        self._on_busy = on_busy
        self._pool = ThreadPoolExecutor(max_workers=1, thread_name_prefix="stt")
        self._lock = threading.Lock()
        self._pending = 0

    @property
    def pending(self) -> int:
        return self._pending

    def submit(self, audio: np.ndarray, hints: Sequence[str] = (), t_offset_ms: int = 0) -> Future:
        with self._lock:
            self._pending += 1
            queued = self._pending - 1  # the one running is not waiting
        if self._on_busy and queued > BUSY_QUEUE:
            self._on_busy(queued)
        return self._pool.submit(self._run, audio, tuple(hints), t_offset_ms)

    def _run(self, audio: np.ndarray, hints: Sequence[str], t_offset_ms: int):
        try:
            return self._t.transcribe(audio, hints, t_offset_ms)
        finally:
            with self._lock:
                self._pending -= 1

    def close(self) -> None:
        self._pool.shutdown(wait=False, cancel_futures=True)
