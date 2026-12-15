"""Shared fixtures for the voice-service tests.

The speech clips are made with the Windows built-in voice by make_fixtures.ps1 and are git-ignored, so the first
test run creates them (about 20 s). Set VOICE_TEST_MODEL to change the Whisper model used by the decode tests
(default base.en: fast to load; small.en is the production default).
"""
from __future__ import annotations

import os
import subprocess
import sys
import wave
from pathlib import Path

import numpy as np
import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))  # `import vad`, `import main` ... work when pytest runs from the repo root

FIXTURES = Path(__file__).resolve().parent / "fixtures"
NEEDED = ["clip_10s.wav", "clip_30s.wav", "pauses.wav", "silence.wav"]


@pytest.fixture(scope="session", autouse=True)
def speech_fixtures() -> Path:
    if not all((FIXTURES / n).exists() for n in NEEDED):
        script = Path(__file__).resolve().parent / "make_fixtures.ps1"
        subprocess.run(
            ["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", str(script)],
            check=True,
            capture_output=True,
        )
    return FIXTURES


def read_pcm16(name: str) -> bytes:
    """Raw 16 kHz mono signed 16-bit PCM of a fixture clip (header removed)."""
    with wave.open(str(FIXTURES / name), "rb") as w:
        assert w.getframerate() == 16000 and w.getnchannels() == 1 and w.getsampwidth() == 2
        return w.readframes(w.getnframes())


def read_float(name: str) -> np.ndarray:
    return np.frombuffer(read_pcm16(name), dtype=np.int16).astype(np.float32) / 32768.0


def frames_20ms(pcm: bytes):
    """What the browser sends: 20 ms frames of 640 bytes."""
    for i in range(0, len(pcm), 640):
        yield pcm[i : i + 640]


@pytest.fixture(scope="session")
def whisper_model_name() -> str:
    return os.environ.get("VOICE_TEST_MODEL", "base.en")
