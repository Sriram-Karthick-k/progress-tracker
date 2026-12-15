"""Spike S2: speed of the two offline voices on this machine.

Prints time to first audio and real-time factor (synthesis seconds / audio seconds) for
  - Kokoro (kokoro-onnx) with the int8 and the full-precision model
  - Piper (piper-tts) with en_US-lessac-medium
on a 20-word sentence, then on a three-sentence reply (the size of one interviewer turn).

Run from the repository root (downloads about 480 MB once into voice-service/models/tts):
    voice-service\\.venv\\Scripts\\python.exe -I voice-service\\bench\\tts_bench.py
Writes a sample of each voice to voice-service/models/tts/sample-<engine>.wav so you can listen.
"""
from __future__ import annotations

import sys
import time
import urllib.request
import wave
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
TTS_DIR = ROOT / "models" / "tts"

KOKORO_BASE = "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/"
KOKORO_FILES = {
    "kokoro-v1.0.int8.onnx": KOKORO_BASE + "kokoro-v1.0.int8.onnx",
    "kokoro-v1.0.onnx": KOKORO_BASE + "kokoro-v1.0.onnx",
    "voices-v1.0.bin": KOKORO_BASE + "voices-v1.0.bin",
}
PIPER_BASE = "https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/lessac/medium/"
PIPER_FILES = {
    "en_US-lessac-medium.onnx": PIPER_BASE + "en_US-lessac-medium.onnx",
    "en_US-lessac-medium.onnx.json": PIPER_BASE + "en_US-lessac-medium.onnx.json",
}

SENTENCE_20 = (
    "Okay, that sounds reasonable, so walk me through what happens when two keys land in the same bucket."
)
REPLY_3 = (
    "That is a good start. "
    "Before you write any code, tell me what the time and space cost would be for that approach. "
    "Then we can look at whether a sorted input lets you do better."
)


def fetch(files: dict[str, str]) -> None:
    TTS_DIR.mkdir(parents=True, exist_ok=True)
    for name, url in files.items():
        dest = TTS_DIR / name
        if dest.exists() and dest.stat().st_size > 0:
            continue
        print(f"  downloading {name} ...", flush=True)
        tmp = dest.with_suffix(dest.suffix + ".part")
        urllib.request.urlretrieve(url, tmp)
        tmp.replace(dest)


def save_wav(path: Path, samples: np.ndarray, rate: int) -> None:
    pcm = (np.clip(samples, -1.0, 1.0) * 32767).astype(np.int16)
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(rate)
        w.writeframes(pcm.tobytes())


def measure(label: str, synth, text: str) -> tuple[float, float, float]:
    """synth(text) -> iterator of (float32 samples, rate). Returns (first_audio_s, total_s, audio_s)."""
    t0 = time.perf_counter()
    first = None
    audio_s = 0.0
    chunks = []
    for samples, rate in synth(text):
        if first is None:
            first = time.perf_counter() - t0
        audio_s += len(samples) / rate
        chunks.append((samples, rate))
    total = time.perf_counter() - t0
    print(
        f"    {label:10s} first audio {first:5.2f}s  total {total:5.2f}s  audio {audio_s:5.1f}s  RTF {total / audio_s:4.2f}"
    )
    return first or total, total, audio_s


def kokoro_synth(model_file: str):
    from kokoro_onnx import Kokoro

    k = Kokoro(str(TTS_DIR / model_file), str(TTS_DIR / "voices-v1.0.bin"))
    voice = "am_michael" if "am_michael" in k.get_voices() else k.get_voices()[0]

    def synth(text: str):
        # one call per sentence so the first audio does not wait for the whole reply
        for s in [p.strip() + "." for p in text.replace("?", ".").split(".") if p.strip()]:
            samples, rate = k.create(s, voice=voice, speed=1.0, lang="en-us")
            yield samples, rate

    return synth, voice


def piper_synth():
    try:
        from piper_tts import PiperVoice
    except ImportError:  # older layout
        from piper import PiperVoice

    v = PiperVoice.load(str(TTS_DIR / "en_US-lessac-medium.onnx"))

    def synth(text: str):
        for chunk in v.synthesize(text):
            samples = chunk.audio_float_array
            yield samples, chunk.sample_rate

    return synth


def run(label: str, make) -> dict:
    print(f"\n[{label}]")
    t0 = time.perf_counter()
    made = make()
    synth = made[0] if isinstance(made, tuple) else made
    extra = f" voice {made[1]}" if isinstance(made, tuple) else ""
    print(f"  load {time.perf_counter() - t0:.1f}s{extra}")
    list(synth("Warm up."))
    f20, t20, a20 = measure("20 words", synth, SENTENCE_20)
    f3, t3, a3 = measure("3 sentences", synth, REPLY_3)
    sample = []
    rate = 24000
    for samples, rate in synth(REPLY_3):
        sample.append(samples)
    save_wav(TTS_DIR / f"sample-{label}.wav", np.concatenate(sample), rate)
    return {"first20": f20, "rtf20": t20 / a20, "first3": f3, "rtf3": t3 / a3}


def main() -> int:
    print(f"models in {TTS_DIR}")
    fetch(KOKORO_FILES)
    fetch(PIPER_FILES)
    results = {
        "kokoro-int8": run("kokoro-int8", lambda: kokoro_synth("kokoro-v1.0.int8.onnx")),
        "kokoro-fp32": run("kokoro-fp32", lambda: kokoro_synth("kokoro-v1.0.onnx")),
        "piper": run("piper", piper_synth),
    }
    print("\nSummary (time to first audio on the 20-word sentence, real-time factor on 3 sentences):")
    for name, r in results.items():
        print(f"  {name:12s} first audio {r['first20']:4.2f}s  RTF {r['rtf3']:4.2f}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
