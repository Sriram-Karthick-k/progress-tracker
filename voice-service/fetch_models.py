"""Downloads the models the voice engine needs into voice-service/models/ and prints progress for the app.

    python fetch_models.py --base 45 --span 45        every model (setup.ps1); skips what is already there
    python fetch_models.py --whisper base.en          one speech model (the benchmark asks for it when small.en is too slow)

Output, one per line (lib/voice/voiceSetupParse.ts reads it):  STEP models <percent> <message>   and   ERROR <message>
Downloads go to a .part file first, so a stopped download is resumed from scratch for that file only, never half-used.
"""
from __future__ import annotations

import argparse
import os
import sys
import threading
import time
import urllib.request
from pathlib import Path
from typing import Callable

os.environ.setdefault("HF_HUB_DISABLE_SYMLINKS_WARNING", "1")

ROOT = Path(__file__).resolve().parent
MODELS = ROOT / "models"
TTS_DIR = MODELS / "tts"

KOKORO_BASE = "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/"
PIPER_BASE = "https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/lessac/medium/"
# the voice files: Kokoro (natural) with Piper (fast) as the fallback voice
VOICE_FILES = {
    "kokoro-v1.0.int8.onnx": KOKORO_BASE + "kokoro-v1.0.int8.onnx",
    "voices-v1.0.bin": KOKORO_BASE + "voices-v1.0.bin",
    "en_US-lessac-medium.onnx": PIPER_BASE + "en_US-lessac-medium.onnx",
    "en_US-lessac-medium.onnx.json": PIPER_BASE + "en_US-lessac-medium.onnx.json",
}
# only used when the size cannot be asked for: the bar is then roughly right instead of missing
ROUGH_SIZE = {"kokoro-v1.0.int8.onnx": 92_000_000, "voices-v1.0.bin": 27_000_000, "en_US-lessac-medium.onnx": 63_000_000, "en_US-lessac-medium.onnx.json": 5_000}
ROUGH_WHISPER = {"small.en": 484_000_000, "base.en": 145_000_000}
WHISPER_FILES = ("config.json", "preprocessor_config.json", "model.bin", "tokenizer.json", "vocabulary.txt", "vocabulary.json")

Report = Callable[[int, str], None]  # (bytes downloaded so far out of the whole job, message)


def say(pct: float, message: str) -> None:
    print(f"STEP models {int(max(0, min(100, pct)))} {message}", flush=True)


def head_size(url: str) -> int:
    try:
        with urllib.request.urlopen(urllib.request.Request(url, method="HEAD"), timeout=20) as r:
            return int(r.headers.get("Content-Length") or 0)
    except Exception:
        return 0


def whisper_dir(name: str) -> Path:
    return MODELS / f"models--Systran--faster-whisper-{name}"


def whisper_present(name: str) -> bool:
    snaps = whisper_dir(name) / "snapshots"
    return snaps.exists() and any((s / "model.bin").exists() for s in snaps.iterdir())


def whisper_size(name: str) -> int:
    try:
        from huggingface_hub import HfApi

        info = HfApi().model_info(f"Systran/faster-whisper-{name}", files_metadata=True)
        return sum(s.size or 0 for s in info.siblings if s.rfilename in WHISPER_FILES) or ROUGH_WHISPER.get(name, 300_000_000)
    except Exception:
        return ROUGH_WHISPER.get(name, 300_000_000)


def fetch_file(name: str, url: str, done_before: int, report: Report, size: int) -> None:
    dest = TTS_DIR / name
    if dest.exists() and dest.stat().st_size > 0:
        return
    TTS_DIR.mkdir(parents=True, exist_ok=True)
    part = dest.with_suffix(dest.suffix + ".part")
    last = [0.0]

    def hook(blocks: int, block: int, _total: int) -> None:
        if time.monotonic() - last[0] > 0.8:  # a line a second is enough for a bar
            last[0] = time.monotonic()
            report(done_before + min(size, blocks * block), f"Downloading {name}")

    urllib.request.urlretrieve(url, part, reporthook=hook)
    part.replace(dest)


def fetch_whisper(name: str, done_before: int, report: Report, size: int) -> None:
    if whisper_present(name):
        return
    from faster_whisper.utils import download_model

    MODELS.mkdir(parents=True, exist_ok=True)
    failure: list[BaseException] = []

    def work() -> None:
        try:
            download_model(name, cache_dir=str(MODELS))
        except BaseException as e:  # reported by the caller, on the main thread
            failure.append(e)

    t = threading.Thread(target=work, daemon=True)
    t.start()
    blobs = whisper_dir(name) / "blobs"
    while t.is_alive():
        got = sum(p.stat().st_size for p in blobs.glob("*") if p.is_file()) if blobs.exists() else 0
        report(done_before + min(size, got), f"Downloading the speech model {name}")
        t.join(1.0)
    if failure:
        raise failure[0]


def ensure_whisper(name: str, report: Report | None = None) -> None:
    """One speech model, with its own progress (the benchmark uses it for base.en)."""
    size = whisper_size(name)
    fetch_whisper(name, 0, report or (lambda b, m: say(b * 100 / max(1, size), m)), size)


def ensure_all(base: int, span: int, stt: str = "small.en") -> None:
    sizes = {n: (head_size(u) or ROUGH_SIZE[n]) for n, u in VOICE_FILES.items()}
    wsize = whisper_size(stt)
    total = sum(sizes.values()) + wsize

    def report(done: int, message: str) -> None:
        say(base + span * done / total, message)

    report(0, "Checking the models")
    done = 0
    for name, url in VOICE_FILES.items():
        fetch_file(name, url, done, report, sizes[name])
        done += sizes[name]
        report(done, f"Have {name}")
    fetch_whisper(stt, done, report, wsize)
    report(total, "Models are in place")


def main() -> int:
    p = argparse.ArgumentParser()
    p.add_argument("--base", type=int, default=0)
    p.add_argument("--span", type=int, default=100)
    p.add_argument("--stt", default="small.en")
    p.add_argument("--whisper", default=None, help="download just this speech model")
    a = p.parse_args()
    try:
        if a.whisper:
            ensure_whisper(a.whisper)
        else:
            ensure_all(a.base, a.span, a.stt)
    except Exception as e:  # a plain message for the page; the details stay in the log
        print(f"{type(e).__name__}: {e}", flush=True)
        print("ERROR The models could not be downloaded. Check the internet connection and the free disk space (about 1 GB), then press Set up again: it carries on from where it stopped.", flush=True)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
