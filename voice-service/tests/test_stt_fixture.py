"""T027: speech to text on the fixture clips (stt.py)."""
from __future__ import annotations

import re
import threading
import time

import numpy as np
import pytest

from conftest import FIXTURES, read_float
from stt import PhraseResult, SerialDecoder, Transcriber, filter_segments


def words_of(text: str) -> list[str]:
    return re.sub(r"[^a-z0-9' ]+", " ", text.lower()).split()


def wer(ref: list[str], hyp: list[str]) -> float:
    d = list(range(len(hyp) + 1))
    for i, r in enumerate(ref, 1):
        prev, d[0] = d[0], i
        for j, h in enumerate(hyp, 1):
            cur = min(d[j] + 1, d[j - 1] + 1, prev + (r != h))
            prev, d[j] = d[j], cur
    return d[len(hyp)] / max(1, len(ref))


@pytest.fixture(scope="module")
def transcriber(whisper_model_name):
    t = Transcriber(model_name=whisper_model_name)
    t.load()
    return t


def test_clip_transcribes_to_its_known_text(transcriber):
    res = transcriber.transcribe(read_float("clip_10s.wav"))
    assert isinstance(res, PhraseResult)
    ref = (FIXTURES / "clip_10s.txt").read_text(encoding="utf-8")
    assert wer(words_of(ref), words_of(res.text)) <= 0.2
    assert res.decode_ms > 0


def test_words_have_times_and_a_probability_between_0_and_1(transcriber):
    res = transcriber.transcribe(read_float("clip_10s.wav"))
    assert len(res.words) >= 15
    for w in res.words:
        assert w["w"]
        assert 0.0 <= w["p"] <= 1.0
        assert isinstance(w["s"], int) and isinstance(w["e"], int)
        assert 0 <= w["s"] <= w["e"] <= 11_000
    assert [w["s"] for w in res.words] == sorted(w["s"] for w in res.words)


def test_a_time_offset_is_added_to_every_word(transcriber):
    a = transcriber.transcribe(read_float("clip_10s.wav"))
    b = transcriber.transcribe(read_float("clip_10s.wav"), t_offset_ms=5000)
    assert abs(b.words[0]["s"] - (a.words[0]["s"] + 5000)) < 200


def test_silence_yields_no_text(transcriber):
    assert transcriber.transcribe(np.zeros(16000 * 3, dtype=np.float32)) is None


def test_noise_yields_no_text(transcriber):
    rng = np.random.default_rng(3)
    noise = rng.normal(0, 0.01, 16000 * 4).astype(np.float32)
    assert transcriber.transcribe(noise) is None


def test_hint_words_are_accepted(transcriber):
    res = transcriber.transcribe(read_float("clip_10s.wav"), hints=["HashMap", "Kafka", "idempotent"])
    assert res is not None and res.text


def test_confidence_filter_drops_unsure_segments():
    class Seg:
        def __init__(self, text, avg_logprob, no_speech_prob):
            self.text, self.avg_logprob, self.no_speech_prob = text, avg_logprob, no_speech_prob

    keep = Seg("a hash map works", -0.3, 0.05)
    unsure = Seg("thank you", -1.6, 0.2)
    silent = Seg("you", -0.9, 0.85)
    assert filter_segments([keep, unsure, silent]) == [keep]
    assert filter_segments([unsure]) == []
    confident_hallucination = Seg("Okay.", -0.23, 0.83)  # what the disfluent prompt made Whisper say on pure noise
    assert filter_segments([confident_hallucination]) == []


def test_serial_decoder_runs_one_at_a_time_in_order_and_reports_busy():
    running = []
    peak = []
    order = []
    lock = threading.Lock()

    class Slow:
        loaded = True

        def transcribe(self, audio, hints=(), t_offset_ms=0):
            with lock:
                running.append(1)
                peak.append(len(running))
            time.sleep(0.05)
            order.append(int(audio[0]))
            with lock:
                running.pop()
            return PhraseResult(text=str(int(audio[0])), words=[], decode_ms=50, avg_logprob=-0.2, no_speech_prob=0.0)

    busy = []
    dec = SerialDecoder(Slow(), on_busy=busy.append)
    futs = [dec.submit(np.full(10, i, dtype=np.float32)) for i in range(5)]
    results = [f.result(timeout=5) for f in futs]
    assert [r.text for r in results] == ["0", "1", "2", "3", "4"]
    assert order == [0, 1, 2, 3, 4]
    assert max(peak) == 1  # never two decodes at once
    assert busy and max(busy) > 2  # more than 2 waiting: the page shows "Catching up"
    dec.close()


def test_device_choice_falls_back_to_the_cpu_when_no_gpu_can_be_used(monkeypatch):
    """No NVIDIA card (this PC has an AMD one) or a GPU that fails to load: the engine runs on the CPU, never stops."""
    import stt

    monkeypatch.setattr(stt, "cuda_available", lambda: False)
    t = stt.Transcriber(device="auto")
    built = []
    monkeypatch.setattr(t, "_build", lambda device, compute_type: built.append((device, compute_type)) or object())
    t.load()
    assert built == [("cpu", "int8")] and t.device == "cpu" and t.loaded

    monkeypatch.setattr(stt, "cuda_available", lambda: True)
    t2 = stt.Transcriber(device="auto")
    calls = []

    def build(device, compute_type):
        calls.append(device)
        if device == "cuda":
            raise RuntimeError("Library cublas64_12.dll is not found")
        return object()

    monkeypatch.setattr(t2, "_build", build)
    t2.load()
    assert calls == ["cuda", "cpu"] and t2.device == "cpu" and t2.compute_type == "int8"
    assert "cublas" in (t2.gpu_error or "")

    t3 = stt.Transcriber(device="auto")
    monkeypatch.setattr(t3, "_build", lambda device, compute_type: object())
    t3.load()
    assert t3.device == "cuda" and t3.compute_type == "float16"
