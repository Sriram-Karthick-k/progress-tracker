"""My recorded voice, one WAV per turn: data/interviews/<loop>/audio/r<round>-t<turn>.wav (16 kHz mono 16-bit PCM).

Only names that match `r<1-2 digits>-t<1-4 digits>.wav` are ever read or written, and every path is checked to stay
inside its loop's audio folder, so a crafted request can never reach another file.
"""
from __future__ import annotations

import shutil
import time
import wave
from pathlib import Path

import numpy as np

from protocol import AUDIO_NAME_RE, SAMPLE_RATE


def valid_name(name: str) -> bool:
    return isinstance(name, str) and AUDIO_NAME_RE.fullmatch(name) is not None


def audio_name(round_: int, turn: int) -> str:
    name = f"r{round_}-t{turn}.wav"
    if not valid_name(name):
        raise ValueError("round must be 0 to 99 and turn 0 to 9999")
    return name


class AudioStore:
    def __init__(self, root: Path) -> None:
        self.root = Path(root)

    def audio_dir(self, loop: int) -> Path | None:
        if not isinstance(loop, int) or isinstance(loop, bool) or loop < 1:
            return None
        return self.root / str(loop) / "audio"

    def path_for(self, loop: int, name: str) -> Path | None:
        folder = self.audio_dir(loop)
        if folder is None or not valid_name(name):
            return None
        path = folder / name
        try:
            if folder.resolve() not in path.resolve().parents:
                return None
        except OSError:
            return None
        return path

    def write_wav(self, loop: int, round_: int, turn: int, samples: np.ndarray) -> str:
        """Save a turn. Float audio is -1..1, integer audio is already 16-bit. Written to a temp file, then renamed."""
        name = audio_name(round_, turn)
        path = self.path_for(loop, name)
        if path is None:
            raise ValueError("bad loop number")
        path.parent.mkdir(parents=True, exist_ok=True)
        if samples.dtype.kind == "f":
            pcm = (np.clip(samples, -1.0, 1.0) * 32767.0).astype("<i2")
        else:
            pcm = samples.astype("<i2")
        tmp = path.with_suffix(".wav.tmp")
        with wave.open(str(tmp), "wb") as w:
            w.setnchannels(1)
            w.setsampwidth(2)
            w.setframerate(SAMPLE_RATE)
            w.writeframes(pcm.tobytes())
        tmp.replace(path)
        return name

    def delete_loop(self, loop: int) -> bool:
        """Remove a loop's audio folder. The loop's session file belongs to the app and is left alone."""
        folder = self.audio_dir(loop)
        if folder is None or not folder.is_dir():
            return False
        shutil.rmtree(folder, ignore_errors=True)
        return True

    def prune(self, older_than_days: int, now: float | None = None) -> int:
        """Delete recordings last written more than `older_than_days` ago. Returns how many files went."""
        if older_than_days < 1 or not self.root.is_dir():
            return 0
        cutoff = (now if now is not None else time.time()) - older_than_days * 86400
        deleted = 0
        for folder in self.root.glob("*/audio"):
            for f in folder.glob("*.wav"):
                if valid_name(f.name) and f.stat().st_mtime < cutoff:
                    f.unlink(missing_ok=True)
                    deleted += 1
            try:
                folder.rmdir()  # only succeeds when it is now empty
            except OSError:
                pass
        return deleted
