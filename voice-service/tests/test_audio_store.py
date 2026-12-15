"""T029: my voice recordings: names, serving with Range, delete and prune (audio_store.py, routes in main.py)."""
from __future__ import annotations

import os
import time
from pathlib import Path

import numpy as np
import pytest
from fastapi.testclient import TestClient

import audio_store
from main import create_app

TOKEN = "test-token-123"


@pytest.fixture()
def data_dir(tmp_path: Path) -> Path:
    return tmp_path / "interviews"


@pytest.fixture()
def client(data_dir: Path) -> TestClient:
    app = create_app(token=TOKEN, app_port=7373, data_dir=data_dir, load_models=False)
    return TestClient(app, headers={"X-Voice-Token": TOKEN})


def tone(seconds: float = 1.0) -> np.ndarray:
    t = np.arange(int(16000 * seconds)) / 16000
    return (0.3 * np.sin(2 * np.pi * 440 * t)).astype(np.float32)


@pytest.mark.parametrize("name", ["r0-t0.wav", "r1-t1.wav", "r12-t1234.wav", "r99-t9999.wav"])
def test_valid_names(name):
    assert audio_store.valid_name(name)


@pytest.mark.parametrize(
    "name",
    ["r123-t1.wav", "r1-t12345.wav", "R1-t1.wav", "r1-t1.WAV", "r1-t1.wav.exe", "../r1-t1.wav", "r1-t1.wav/", "r1-t1", "", "r-t1.wav",
     "r1\\t1.wav", "r1-t1.wav\n", "..", "r1-t-1.wav"],
)
def test_invalid_names(name):
    assert not audio_store.valid_name(name)


def test_path_for_stays_inside_the_loops_audio_folder(data_dir):
    store = audio_store.AudioStore(data_dir)
    p = store.path_for(3, "r0-t1.wav")
    assert p == data_dir / "3" / "audio" / "r0-t1.wav"
    assert store.path_for(3, "../session.json") is None
    assert store.path_for(0, "r0-t1.wav") is None
    assert store.path_for(-1, "r0-t1.wav") is None


def test_write_wav_makes_a_16k_mono_pcm_file(data_dir):
    import wave

    store = audio_store.AudioStore(data_dir)
    name = store.write_wav(2, 1, 4, tone(0.5))
    assert name == "r1-t4.wav"
    with wave.open(str(data_dir / "2" / "audio" / name), "rb") as w:
        assert (w.getframerate(), w.getnchannels(), w.getsampwidth()) == (16000, 1, 2)
        assert w.getnframes() == 8000
    assert not list((data_dir / "2" / "audio").glob("*.tmp"))  # written to a temp file, then renamed


def test_get_serves_the_file(client, data_dir):
    audio_store.AudioStore(data_dir).write_wav(1, 0, 1, tone(1.0))
    r = client.get("/v1/audio/1/r0-t1.wav")
    assert r.status_code == 200
    assert r.headers["content-type"].startswith("audio/")
    assert len(r.content) == 44 + 32000
    assert r.content[:4] == b"RIFF"


def test_range_requests_work(client, data_dir):
    audio_store.AudioStore(data_dir).write_wav(1, 0, 1, tone(1.0))
    total = 44 + 32000
    r = client.get("/v1/audio/1/r0-t1.wav", headers={"Range": "bytes=0-99"})
    assert r.status_code == 206
    assert r.headers["content-range"] == f"bytes 0-99/{total}"
    assert len(r.content) == 100
    tail = client.get("/v1/audio/1/r0-t1.wav", headers={"Range": f"bytes={total - 50}-"})
    assert tail.status_code == 206
    assert len(tail.content) == 50
    assert client.get("/v1/audio/1/r0-t1.wav", headers={"Range": "bytes=0-9"}).headers.get("accept-ranges") == "bytes"


def test_missing_and_malicious_names_are_never_served(client, data_dir):
    (data_dir / "1").mkdir(parents=True)
    (data_dir / "1" / "session.json").write_text('{"secret": true}')
    for path in [
        "/v1/audio/1/r0-t1.wav",  # does not exist
        "/v1/audio/1/session.json",
        "/v1/audio/1/..%2fsession.json",
        "/v1/audio/1/%2e%2e%2fsession.json",
        "/v1/audio/1/r0-t1.wav%00.txt",
        "/v1/audio/0/r0-t1.wav",
        "/v1/audio/abc/r0-t1.wav",
    ]:
        r = client.get(path)
        assert r.status_code in (404, 422), (path, r.status_code)
        assert b"secret" not in r.content


def test_delete_removes_a_loops_audio(client, data_dir):
    store = audio_store.AudioStore(data_dir)
    store.write_wav(1, 0, 1, tone(0.2))
    store.write_wav(2, 0, 1, tone(0.2))
    r = client.delete("/v1/audio/1")
    assert r.status_code == 200 and r.json() == {"deleted": True}
    assert not (data_dir / "1" / "audio").exists()
    assert (data_dir / "2" / "audio" / "r0-t1.wav").exists()  # another loop is untouched
    assert client.delete("/v1/audio/1").json() == {"deleted": False}


def test_delete_keeps_the_session_file(client, data_dir):
    audio_store.AudioStore(data_dir).write_wav(1, 0, 1, tone(0.2))
    (data_dir / "1" / "session.json").write_text("{}")
    client.delete("/v1/audio/1")
    assert (data_dir / "1" / "session.json").exists()  # only the audio folder goes; the app owns the session


def test_prune_removes_files_older_than_the_limit(client, data_dir):
    store = audio_store.AudioStore(data_dir)
    old = store.write_wav(1, 0, 1, tone(0.2))
    new = store.write_wav(1, 0, 2, tone(0.2))
    forty_days = time.time() - 40 * 86400
    os.utime(data_dir / "1" / "audio" / old, (forty_days, forty_days))
    r = client.post("/v1/audio/prune", json={"olderThanDays": 30})
    assert r.status_code == 200 and r.json() == {"deleted": 1}
    assert not (data_dir / "1" / "audio" / old).exists()
    assert (data_dir / "1" / "audio" / new).exists()


def test_prune_checks_its_body(client):
    assert client.post("/v1/audio/prune", json={"olderThanDays": 0}).status_code == 422
    assert client.post("/v1/audio/prune", json={}).status_code == 422


def test_audio_routes_need_the_token(data_dir):
    app = create_app(token=TOKEN, app_port=7373, data_dir=data_dir, load_models=False)
    bare = TestClient(app)
    assert bare.get("/v1/audio/1/r0-t1.wav").status_code == 401
    assert bare.delete("/v1/audio/1").status_code == 401
    assert bare.post("/v1/audio/prune", json={"olderThanDays": 30}).status_code == 401
