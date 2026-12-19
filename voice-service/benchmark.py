"""Measures the speech engine on this PC and writes voice-service/engine.json (what the service reads at start).

Run by setup.ps1 after the models are in place:  python benchmark.py --base 90 --span 10

  - the interviewer's voice: Kokoro when it makes speech at twice real time or better with the first sentence of a reply inside a
    second, otherwise Piper (research.md R4)
  - the speech model: small.en when a 20 second phrase decodes in 6 seconds or less, otherwise base.en (research.md R1)
The speech for the speed test is made by the voice itself, so no recordings are needed and nothing leaves the PC.
Output: STEP benchmark <percent> <message>  and  ERROR <message>.
"""
from __future__ import annotations

import argparse
import json
import os
import platform
import sys
import time
from datetime import date
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT))

KOKORO_REAL_TIME = 0.5  # synthesis seconds per audio second: 0.5 is twice real time
KOKORO_FIRST_AUDIO_S = 1.0
STT_PHRASE_S = 20
STT_MAX_DECODE_S = 6.0
THREADS = 4

WARM_UP = "Okay."
SENTENCE = "Okay, that sounds reasonable, so walk me through what happens when two keys land in the same bucket."
REPLY = (
    "That is a good start. Before you write any code, tell me what the time and space cost would be for that approach. "
    "Then we can look at whether a sorted input lets you do better."
)


def say(pct: float, message: str) -> None:
    print(f"STEP benchmark {int(max(0, min(100, pct)))} {message}", flush=True)


def resample_16k(samples: np.ndarray, rate: int) -> np.ndarray:
    if rate == 16000:
        return samples.astype(np.float32)
    n = int(len(samples) * 16000 / rate)
    return np.interp(np.linspace(0, len(samples) - 1, n), np.arange(len(samples)), samples).astype(np.float32)


def time_voice(engine) -> dict:
    """First audio on the first sentence of a reply, and the real-time factor on the whole reply (one interviewer turn).

    The engine is warmed up first, the way the service does at start, so the numbers are what a turn in a round gets and not
    the one-off cost of the very first sentence after loading.
    """
    engine.load()
    assert engine.synth(WARM_UP) is not None
    parts = [p.strip() + "." for p in REPLY.replace("?", ".").split(".") if p.strip()]
    t0 = time.perf_counter()
    first = engine.synth(parts[0])
    first_s = time.perf_counter() - t0
    assert first is not None
    t0 = time.perf_counter()
    audio_s = 0.0
    for part in parts:
        out = engine.synth(part)
        assert out is not None
        audio_s += len(out[0]) / out[1]
    return {"firstAudioS": first_s, "rtf": (time.perf_counter() - t0) / max(0.1, audio_s)}


def speech_of(engine, seconds: int) -> np.ndarray:
    """About `seconds` of speech at 16 kHz, made by the voice from the benchmark sentences."""
    parts: list[np.ndarray] = []
    while sum(len(p) for p in parts) < seconds * 16000:
        for text in (SENTENCE, REPLY):
            out = engine.synth(text)
            assert out is not None
            parts.append(resample_16k(out[0], out[1]))
    return np.concatenate(parts)[: seconds * 16000]


def time_decode(model: str, audio: np.ndarray) -> float:
    from stt import Transcriber

    t = Transcriber(model_name=model, threads=THREADS, device="cpu")  # the CPU figure: the slowest the engine will ever be
    t.load()
    # the better of two runs: another program busy for a few seconds must not make the PC look slower than it is
    best = float("inf")
    for _ in range(2):
        t0 = time.perf_counter()
        t.transcribe(audio)
        best = min(best, time.perf_counter() - t0)
    return best


def cpu_name() -> str:
    return platform.processor() or platform.machine()


def main() -> int:
    p = argparse.ArgumentParser()
    p.add_argument("--base", type=int, default=0)
    p.add_argument("--span", type=int, default=100)
    a = p.parse_args()
    at = lambda f: a.base + a.span * f  # noqa: E731

    try:
        from tts import KokoroEngine, PiperEngine, load_engine_config

        previous = load_engine_config()
        say(at(0.05), "Testing the interviewer's voice")
        kokoro = KokoroEngine()
        k = time_voice(kokoro)
        voice, voice_name = kokoro, "kokoro"
        measured = k
        if not (k["rtf"] <= KOKORO_REAL_TIME and k["firstAudioS"] <= KOKORO_FIRST_AUDIO_S):
            say(at(0.3), "Kokoro is slow on this PC, so the faster Piper voice is used")
            piper = PiperEngine()
            measured = time_voice(piper)
            voice, voice_name = piper, "piper"

        say(at(0.45), "Testing the speech recognition")
        audio = speech_of(voice, STT_PHRASE_S)
        stt = "small.en"
        took = time_decode(stt, audio)
        if took > STT_MAX_DECODE_S:
            say(at(0.7), "small.en is slow on this PC, so base.en is used")
            from fetch_models import ensure_whisper

            ensure_whisper("base.en")
            stt = "base.en"
            took = time_decode(stt, audio)

        config = {
            "stt": stt,
            "tts": voice_name,
            "kokoroModel": previous.get("kokoroModel", "kokoro-v1.0.int8.onnx"),
            "piperVoice": previous.get("piperVoice", "en_US-lessac-medium"),
            **({"sttCpp": previous["sttCpp"]} if previous.get("sttCpp") else {}),  # the GPU engine is set up by hand: keep it
            "benchmark": {"sttRtf": round(took / STT_PHRASE_S, 2), "ttsRtf": round(measured["rtf"], 2)},
            "measuredOn": f"{date.today().isoformat()}, {cpu_name()}, {os.cpu_count()} cores, {THREADS} threads, int8",
            "note": "Written by voice-service/setup.ps1 (benchmark.py) on this PC.",
        }
        (ROOT / "engine.json").write_text(json.dumps(config, indent=2) + "\n", encoding="utf-8")
        say(a.base + a.span, f"{stt} and {voice_name} measured")
    except Exception as e:
        print(f"{type(e).__name__}: {e}", flush=True)
        print("ERROR The speed test failed. Press Set up again; if it keeps failing, restart the app and try once more.", flush=True)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
