"""Spike S1: speed and accuracy of faster-whisper on this machine.

Prints, for base.en and small.en (int8, 4 threads):
  - real-time factor (decode seconds / audio seconds) on the 10 s, 30 s and 60 s clips
  - word error rate against the known text of each clip
  - decode time of a 20 s phrase (the size of one pause-chunked decode in a live turn)
  - whether the installed faster-whisper accepts `hotwords`

Run from the repository root:
    voice-service\\.venv\\Scripts\\python.exe voice-service\\bench\\stt_bench.py
Run voice-service/tests/make_fixtures.ps1 first.
"""
from __future__ import annotations

import inspect
import re
import sys
import time
import wave
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
FIXTURES = ROOT / "tests" / "fixtures"
MODELS = ROOT / "models"
THREADS = 4
MODEL_NAMES = ["base.en", "small.en"]
CLIPS = ["clip_10s", "clip_30s", "clip_60s"]


def read_wav(path: Path) -> np.ndarray:
    with wave.open(str(path), "rb") as w:
        assert w.getframerate() == 16000 and w.getnchannels() == 1 and w.getsampwidth() == 2
        raw = w.readframes(w.getnframes())
    return np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0


def words(text: str) -> list[str]:
    return re.sub(r"[^a-z0-9' ]+", " ", text.lower()).split()


def wer(ref: list[str], hyp: list[str]) -> float:
    d = list(range(len(hyp) + 1))
    for i, r in enumerate(ref, 1):
        prev, d[0] = d[0], i
        for j, h in enumerate(hyp, 1):
            cur = min(d[j] + 1, d[j - 1] + 1, prev + (r != h))
            prev, d[j] = d[j], cur
    return d[len(hyp)] / max(1, len(ref))


def decode(model, audio: np.ndarray, **kw) -> tuple[str, float]:
    t0 = time.perf_counter()
    segments, _info = model.transcribe(
        audio,
        language="en",
        beam_size=1,
        condition_on_previous_text=False,
        vad_filter=False,
        word_timestamps=True,
        **kw,
    )
    text = " ".join(s.text.strip() for s in segments)  # the generator runs the decode
    return text, time.perf_counter() - t0


def main() -> int:
    from faster_whisper import WhisperModel

    try:
        import faster_whisper

        version = getattr(faster_whisper, "__version__", "unknown")
    except Exception:
        version = "unknown"
    print(f"faster-whisper {version}, {THREADS} threads, int8, models in {MODELS}")
    has_hotwords = "hotwords" in inspect.signature(WhisperModel.transcribe).parameters
    print(f"transcribe() accepts hotwords: {has_hotwords}")

    MODELS.mkdir(exist_ok=True)
    results = {}
    for name in MODEL_NAMES:
        t0 = time.perf_counter()
        model = WhisperModel(name, device="cpu", compute_type="int8", cpu_threads=THREADS, download_root=str(MODELS))
        print(f"\n[{name}] load {time.perf_counter() - t0:.1f}s")
        decode(model, np.zeros(16000, dtype=np.float32))  # warm-up
        rows = []
        for clip in CLIPS:
            audio = read_wav(FIXTURES / f"{clip}.wav")
            dur = len(audio) / 16000
            text, took = decode(model, audio)
            ref = (FIXTURES / f"{clip}.txt").read_text(encoding="utf-8")
            err = wer(words(ref), words(text))
            rows.append((clip, dur, took, took / dur, err))
            print(f"  {clip:9s} audio {dur:5.1f}s  decode {took:5.1f}s  RTF {took / dur:4.2f}  WER {err * 100:4.1f}%")
        phrase = read_wav(FIXTURES / "clip_30s.wav")[: 20 * 16000]
        _, took20 = decode(model, phrase)
        print(f"  20 s phrase decode {took20:.1f}s")
        if has_hotwords:
            audio = read_wav(FIXTURES / "clip_30s.wav")
            text, took = decode(model, audio, hotwords="HashMap Kafka idempotent sharding bloom filter trie")
            ref = (FIXTURES / "clip_30s.txt").read_text(encoding="utf-8")
            print(f"  clip_30s with hotwords: WER {wer(words(ref), words(text)) * 100:4.1f}%  decode {took:.1f}s")
        results[name] = (rows, took20)
        del model

    print("\nSummary (RTF on the 30 s clip, 20 s phrase decode):")
    for name, (rows, took20) in results.items():
        r30 = next(r for r in rows if r[0] == "clip_30s")
        print(f"  {name:8s} RTF {r30[3]:4.2f}  WER {r30[4] * 100:4.1f}%  20 s phrase {took20:.1f}s")
    return 0


if __name__ == "__main__":
    sys.exit(main())
