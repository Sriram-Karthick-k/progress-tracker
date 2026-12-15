"""Text to speech, offline. Two engines behind one interface: Kokoro (more natural) and Piper (much faster).

Which one is used comes from voice-service/engine.json, written from the speed measurements at setup
(research.md R4: Kokoro only if it synthesises at 2x real time or better on this CPU). The page sends one or two
sentences at a time and plays them back to back, so the first words start while the rest is still being made.
"""
from __future__ import annotations

import io
import json
import threading
import wave
from abc import ABC, abstractmethod
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent
MODELS_DIR = ROOT / "models"
TTS_DIR = MODELS_DIR / "tts"
ENGINE_FILE = ROOT / "engine.json"

KOKORO_DEFAULT_MODEL = "kokoro-v1.0.int8.onnx"
KOKORO_VOICES = "voices-v1.0.bin"
KOKORO_DEFAULT_VOICE = "af_heart"
PIPER_DEFAULT_VOICE = "en_US-lessac-medium"
ORT_THREADS = 4  # the speech model and the interviewer's voice share a 6-core CPU with Next and the Claude CLI


def load_engine_config(path: Path = ENGINE_FILE) -> dict:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def to_wav_bytes(samples: np.ndarray, rate: int) -> bytes:
    pcm = (np.clip(samples, -1.0, 1.0) * 32767.0).astype("<i2")
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(rate)
        w.writeframes(pcm.tobytes())
    return buf.getvalue()


class TtsEngine(ABC):
    name: str = ""
    default_voice: str = ""

    def __init__(self) -> None:
        self.loaded = False
        self._lock = threading.Lock()  # one synthesis at a time
        self._cancel_gen = 0

    @abstractmethod
    def load(self) -> None: ...

    @abstractmethod
    def voices(self) -> list[dict]: ...

    @abstractmethod
    def _synth(self, text: str, voice: str, speed: float) -> tuple[np.ndarray, int]: ...

    def cancel(self) -> None:
        """Stop what is being made: the call in progress returns None instead of audio."""
        self._cancel_gen += 1

    def synth(self, text: str, voice: str | None = None, speed: float = 1.0) -> tuple[np.ndarray, int] | None:
        """Samples (float32 -1..1) and the sample rate, or None when cancelled meanwhile."""
        gen = self._cancel_gen
        with self._lock:
            if gen != self._cancel_gen:
                return None
            samples, rate = self._synth(text, voice or self.default_voice, speed)
        if gen != self._cancel_gen:
            return None
        return samples, rate


_ACCENT = {"a": "US", "b": "UK"}
_GENDER = {"f": "female", "m": "male"}


class KokoroEngine(TtsEngine):
    name = "kokoro"
    default_voice = KOKORO_DEFAULT_VOICE

    def __init__(self, model_file: str = KOKORO_DEFAULT_MODEL, models_dir: Path = TTS_DIR) -> None:
        super().__init__()
        self.model_file = model_file
        self.dir = Path(models_dir)
        self._k = None

    def load(self) -> None:
        import onnxruntime as ort
        from kokoro_onnx import Kokoro

        so = ort.SessionOptions()
        so.intra_op_num_threads = ORT_THREADS
        so.log_severity_level = 4
        session = ort.InferenceSession(str(self.dir / self.model_file), sess_options=so, providers=["CPUExecutionProvider"])
        self._k = Kokoro.from_session(session, str(self.dir / KOKORO_VOICES))
        ids = self._k.get_voices()
        if self.default_voice not in ids and ids:
            self.default_voice = ids[0]
        self._k.create("Ready.", voice=self.default_voice, speed=1.0, lang="en-us")  # warm up
        self.loaded = True

    def voices(self) -> list[dict]:
        out = []
        for vid in sorted(self._k.get_voices()) if self._k else []:
            if len(vid) < 4 or vid[0] not in _ACCENT or vid[1] not in _GENDER or vid[2] != "_":
                continue  # English voices only (af_, am_, bf_, bm_)
            name = vid[3:].replace("_", " ").title()
            out.append({"id": vid, "label": f"{name} ({_ACCENT[vid[0]]}, {_GENDER[vid[1]]})", "lang": "en-US" if vid[0] == "a" else "en-GB"})
        return out

    def _synth(self, text: str, voice: str, speed: float) -> tuple[np.ndarray, int]:
        lang = "en-gb" if voice.startswith("b") else "en-us"
        samples, rate = self._k.create(text, voice=voice, speed=speed, lang=lang)
        return samples.astype(np.float32), int(rate)


class PiperEngine(TtsEngine):
    name = "piper"
    default_voice = PIPER_DEFAULT_VOICE

    def __init__(self, models_dir: Path = TTS_DIR) -> None:
        super().__init__()
        self.dir = Path(models_dir)
        self._voices: dict[str, object] = {}

    def _voice_files(self) -> list[Path]:
        return sorted(p for p in self.dir.glob("*.onnx") if p.with_suffix(".onnx.json").exists() and not p.name.startswith("kokoro"))

    def load(self) -> None:
        files = self._voice_files()
        if not files:
            raise FileNotFoundError(f"No Piper voice found in {self.dir}")
        if all(p.stem != self.default_voice for p in files):
            self.default_voice = files[0].stem
        self._get(self.default_voice)
        self.loaded = True

    def _get(self, voice: str):
        if voice not in self._voices:
            try:
                from piper_tts import PiperVoice
            except ImportError:
                from piper import PiperVoice
            path = self.dir / f"{voice}.onnx"
            if not path.exists():
                raise ValueError(f"Unknown voice {voice}")
            self._voices[voice] = PiperVoice.load(str(path))
        return self._voices[voice]

    def voices(self) -> list[dict]:
        return [{"id": p.stem, "label": p.stem.replace("_", " ").replace("-", " "), "lang": p.stem.split("-")[0].replace("_", "-")} for p in self._voice_files()]

    def _synth(self, text: str, voice: str, speed: float) -> tuple[np.ndarray, int]:
        from piper_tts import SynthesisConfig

        v = self._get(voice)
        chunks, rate = [], 22050
        for c in v.synthesize(text, syn_config=SynthesisConfig(length_scale=1.0 / max(0.5, speed))):
            chunks.append(c.audio_float_array)
            rate = c.sample_rate
        return (np.concatenate(chunks) if chunks else np.zeros(0, dtype=np.float32)).astype(np.float32), int(rate)


def choose_engine(config: dict | None = None, models_dir: Path = TTS_DIR) -> TtsEngine:
    """The engine named in engine.json; Kokoro when its files are present, otherwise Piper."""
    cfg = config if config is not None else load_engine_config()
    want = cfg.get("tts")
    kokoro_ok = (Path(models_dir) / cfg.get("kokoroModel", KOKORO_DEFAULT_MODEL)).exists() and (Path(models_dir) / KOKORO_VOICES).exists()
    if want == "piper" or (want != "kokoro" and not kokoro_ok):
        e = PiperEngine(models_dir)
        if cfg.get("piperVoice"):
            e.default_voice = cfg["piperVoice"]
        return e
    return KokoroEngine(cfg.get("kokoroModel", KOKORO_DEFAULT_MODEL), models_dir)
