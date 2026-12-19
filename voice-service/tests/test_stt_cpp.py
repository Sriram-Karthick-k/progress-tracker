"""The whisper.cpp (Vulkan) speech engine: how its answer becomes words, when it is chosen, what happens when it cannot start.

No GPU and no whisper-server are needed: a small HTTP server in the test stands in for whisper-server.
"""
from __future__ import annotations

import json
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer
from types import SimpleNamespace

import numpy as np
import pytest

import main
import stt
import stt_cpp


def tok(word, start, end, p=0.95):
    return {"word": word, "start": start, "end": end, "probability": p}


def segment(tokens, text=None, logprob=-0.05, no_speech=0.0):
    return {"text": text or "".join(t["word"] for t in tokens), "avg_logprob": logprob, "no_speech_prob": no_speech, "words": tokens}


def speech(seconds=2.0):
    return (np.random.default_rng(3).standard_normal(int(seconds * 16000)) * 0.05).astype(np.float32)


# ---- tokens to words ---------------------------------------------------------------------------------------------

def test_word_pieces_without_a_leading_space_continue_the_word_and_their_probabilities_are_averaged():
    words = stt_cpp.words_of([tok(" Kaf", 0.0, 0.2, 0.8), tok("ka", 0.2, 0.4, 0.6), tok(" is", 0.4, 0.6, 1.0), tok(" fast", 0.6, 0.9), tok(".", 0.9, 0.95)])
    assert [w.word for w in words] == [" Kafka", " is", " fast."]
    assert (words[0].start, words[0].end) == (0.0, 0.4)
    assert words[0].probability == pytest.approx(0.7)


def test_the_first_words_after_a_pause_all_stamped_with_one_time_are_spread_and_kept():
    # exactly what whisper.cpp gave for "... share the work. [2 s pause] An idempotent consumer can process ..."
    tokens = [tok(" work.", 3.52, 3.94), tok(" An", 6.16, 6.16), tok(" idempotent", 6.16, 6.16), tok(" consumer", 6.16, 6.16), tok(" can", 6.17, 6.17), tok(" process", 6.32, 6.83)]
    words = stt_cpp.words_of(tokens)
    starts = [w.start for w in words]
    assert starts == sorted(starts) and all(b.start >= a.end - 1e-9 for a, b in zip(words, words[1:]))
    assert all(w.end - w.start >= stt.MIN_WORD_MS / 1000 for w in words[1:])
    assert words[1].start == pytest.approx(6.16) and words[4].end == pytest.approx(6.32)
    kept = stt.drop_invented([{"w": w.word.strip(), "s": int(w.start * 1000), "e": int(w.end * 1000)} for w in words], audio_ms=7000)
    assert [w["w"] for w in kept] == ["work.", "An", "idempotent", "consumer", "can", "process"]


def test_a_run_of_words_with_no_time_at_the_very_end_is_left_alone_so_made_up_endings_are_still_dropped():
    tokens = [tok(" which", 0.3, 0.7), tok(" has", 0.7, 1.0)] + [tok(" log" if i % 2 else " n", 1.0, 1.0) for i in range(12)]
    seg = SimpleNamespace(text="", words=stt_cpp.words_of(tokens), avg_logprob=-0.2, no_speech_prob=0.01)
    seg.text = "".join(w.word for w in seg.words)
    res = stt.phrase_result([seg], audio_ms=1100, t_offset_ms=0, decode_ms=1)
    assert res is not None and res.text == "which has"


# ---- the answer of the server ------------------------------------------------------------------------------------

def test_an_answer_goes_through_the_same_filters_and_comes_out_as_a_phrase_result():
    answer = {
        "segments": [
            segment([tok(" hash", 0.1, 0.4, 0.9), tok(" map", 0.4, 0.7, 0.9)], text=" hash map"),
            segment([tok(" thank", 1.0, 1.2), tok(" you", 1.2, 1.4)], text=" thank you", no_speech=0.9),  # probably silence
            segment([tok(" um", 1.5, 1.7), tok(" what", 1.7, 1.9)], text=" um what", logprob=-1.4),  # not trusted
        ]
    }
    segs = stt.filter_segments(stt_cpp.segments_of(answer))
    res = stt.phrase_result(segs, audio_ms=2000, t_offset_ms=500, decode_ms=42)
    assert res.text == "hash map" and [w["w"] for w in res.words] == ["hash", "map"]
    assert res.words[0]["s"] == 600 and res.decode_ms == 42


# ---- a stand-in server -------------------------------------------------------------------------------------------

class Fake:
    """whisper-server as far as the engine is concerned: /health and /inference."""

    def __init__(self, answer):
        outer = self
        self.requests: list[bytes] = []
        self.answer = answer

        class H(BaseHTTPRequestHandler):
            def log_message(self, *a):  # noqa: D401
                pass

            def do_GET(self):
                self.send_response(200)
                self.end_headers()
                self.wfile.write(b'{"status":"ok"}')

            def do_POST(self):
                outer.requests.append(self.rfile.read(int(self.headers["Content-Length"])))
                body = json.dumps(outer.answer).encode()
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.end_headers()
                self.wfile.write(body)

        self.http = HTTPServer(("127.0.0.1", 0), H)
        threading.Thread(target=self.http.serve_forever, daemon=True).start()

    @property
    def port(self):
        return self.http.server_address[1]

    def close(self):
        self.http.shutdown()
        self.http.server_close()  # the port is closed too: a connection is refused, not left waiting


def engine_on(fake: Fake, tmp_path) -> stt_cpp.WhisperCppTranscriber:
    t = stt_cpp.WhisperCppTranscriber(tmp_path / "whisper-server.exe", tmp_path / "ggml-large-v3-turbo-q5_0.bin")
    t._port = fake.port
    t._proc = SimpleNamespace(poll=lambda: None, terminate=lambda: None, wait=lambda timeout=None: 0, kill=lambda: None)  # "running"
    t.loaded = True
    return t


def test_a_phrase_is_sent_with_the_hints_in_the_prompt_and_answered(tmp_path):
    fake = Fake({"segments": [segment([tok(" hash", 0.1, 0.4), tok(" map", 0.4, 0.7)], text=" hash map")]})
    try:
        t = engine_on(fake, tmp_path)
        res = t.transcribe(speech(2.0), ["Kafka", "bloom filter"], t_offset_ms=0)
        assert res is not None and res.text == "hash map"
        sent = fake.requests[0].decode("latin-1")
        assert 'name="prompt"' in sent and "Kafka, bloom filter." in sent
        for want in ('name="language"\r\n\r\nen', 'name="temperature_inc"\r\n\r\n0.0', 'name="response_format"\r\n\r\nverbose_json', 'name="max_len"'):
            assert want in sent
        assert b"RIFF" in fake.requests[0]  # the audio went as a wav file
    finally:
        fake.close()


def test_silence_and_very_short_clips_are_not_sent_at_all(tmp_path):
    fake = Fake({"segments": []})
    try:
        t = engine_on(fake, tmp_path)
        assert t.transcribe(np.zeros(32000, dtype=np.float32)) is None
        assert t.transcribe(speech(0.1)) is None
        assert fake.requests == []
    finally:
        fake.close()


def test_a_server_that_does_not_answer_is_stopped_and_the_error_says_so(tmp_path):
    fake = Fake({"segments": []})
    t = engine_on(fake, tmp_path)
    fake.close()  # nobody is listening any more
    with pytest.raises(RuntimeError, match="did not answer"):
        t.transcribe(speech(2.0))
    assert t._proc is None  # the next phrase starts a fresh server


def test_model_name_and_quantisation_come_from_the_file_name(tmp_path):
    t = stt_cpp.WhisperCppTranscriber(tmp_path / "s.exe", tmp_path / "ggml-large-v3-turbo-q5_0.bin")
    assert (t.model_name, t.compute_type, t.device) == ("large-v3-turbo-q5_0", "q5_0", "vulkan")
    assert stt_cpp.WhisperCppTranscriber(tmp_path / "s.exe", tmp_path / "ggml-medium.en.bin").compute_type == "f16"


# ---- choosing the engine -----------------------------------------------------------------------------------------

def test_the_gpu_engine_is_chosen_only_when_set_up_on_disk_and_there_is_no_nvidia_gpu(tmp_path, monkeypatch):
    monkeypatch.setattr(stt_cpp, "ROOT", tmp_path)
    cfg = {"sttCpp": {"server": "s.exe", "model": "m.bin"}}
    assert stt_cpp.from_config(cfg, cuda=False) is None  # named, but not on disk
    (tmp_path / "s.exe").write_bytes(b"x")
    (tmp_path / "m.bin").write_bytes(b"x")
    assert stt_cpp.from_config(cfg, cuda=False) is not None
    assert stt_cpp.from_config(cfg, cuda=True) is None  # CUDA is the better engine on an NVIDIA GPU
    assert stt_cpp.from_config({}, cuda=False) is None


class Broken:
    loaded = False

    def load(self):
        raise RuntimeError("whisper.cpp found no Vulkan GPU, so it would run on the CPU")


def test_when_the_gpu_engine_cannot_start_the_service_carries_on_with_the_cpu_engine(monkeypatch):
    monkeypatch.setattr(main.stt_cpp, "from_config", lambda cfg, cuda: Broken())
    monkeypatch.setattr(main, "load_engine_config", lambda: {"stt": "base.en", "sttCpp": {"server": "x", "model": "y"}})
    monkeypatch.setattr(main, "cuda_available", lambda: False)
    monkeypatch.setattr(main, "choose_engine", lambda cfg: SimpleNamespace(load=lambda: None, name="piper", default_voice="v", loaded=True))
    svc = main.Service("t", 7373, None, None, None)
    assert isinstance(svc.stt, Broken) and svc.stt_cpu is not None
    monkeypatch.setattr(svc.stt_cpu, "load", lambda: setattr(svc.stt_cpu, "loaded", True))
    svc.load_all()
    assert svc.state == "ready" and svc.stt is svc.stt_cpu
    assert "no Vulkan GPU" in (svc.stt.gpu_error or "")


def test_a_model_named_on_the_command_line_is_never_replaced_by_the_gpu_engine(monkeypatch):
    monkeypatch.setattr(main.stt_cpp, "from_config", lambda cfg, cuda: pytest.fail("the GPU engine must not be looked for"))
    monkeypatch.setattr(main, "load_engine_config", lambda: {"stt": "small.en", "sttCpp": {"server": "x", "model": "y"}})
    svc = main.Service("t", 7373, None, None, "base.en")
    assert svc.stt.model_name == "base.en" and svc.stt_cpu is None
