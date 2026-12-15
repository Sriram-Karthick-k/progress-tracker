"""T028: only the app on this PC may use the voice service (token, origin, loopback)."""
from __future__ import annotations

import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

import main
import protocol

TOKEN = "test-token-123"
APP = "http://localhost:7373"


@pytest.fixture()
def app(tmp_path):
    return main.create_app(token=TOKEN, app_port=7373, data_dir=tmp_path / "interviews", load_models=False)


@pytest.fixture()
def client(app):
    return TestClient(app)


def test_missing_token_is_401(client):
    r = client.get("/v1/health")
    assert r.status_code == 401
    assert "error" in r.json()


def test_wrong_token_is_401(client):
    assert client.get("/v1/health", headers={"X-Voice-Token": "nope"}).status_code == 401
    assert client.get("/v1/health", headers={"X-Voice-Token": TOKEN + "x"}).status_code == 401
    assert client.get("/v1/health", headers={"X-Voice-Token": ""}).status_code == 401


def test_good_token_without_an_origin_is_allowed(client):
    r = client.get("/v1/health", headers={"X-Voice-Token": TOKEN})
    assert r.status_code == 200
    body = r.json()
    assert body["status"] in ("loading", "ready", "error")
    assert "stt" in body and "tts" in body


@pytest.mark.parametrize("origin", ["http://localhost:7373", "http://127.0.0.1:7373"])
def test_the_apps_own_origins_are_allowed(client, origin):
    r = client.get("/v1/health", headers={"X-Voice-Token": TOKEN, "Origin": origin})
    assert r.status_code == 200
    assert r.headers.get("access-control-allow-origin") == origin


@pytest.mark.parametrize(
    "origin",
    ["http://evil.example", "http://localhost:7374", "https://localhost:7373", "http://localhost.evil.com:7373", "http://127.0.0.1", "null"],
)
def test_any_other_origin_is_403_even_with_the_token(client, origin):
    r = client.get("/v1/health", headers={"X-Voice-Token": TOKEN, "Origin": origin})
    assert r.status_code == 403
    assert "access-control-allow-origin" not in r.headers


def test_the_origin_check_uses_the_apps_port(tmp_path):
    other = main.create_app(token=TOKEN, app_port=3000, data_dir=tmp_path, load_models=False)
    c = TestClient(other)
    assert c.get("/v1/health", headers={"X-Voice-Token": TOKEN, "Origin": "http://localhost:3000"}).status_code == 200
    assert c.get("/v1/health", headers={"X-Voice-Token": TOKEN, "Origin": "http://localhost:7373"}).status_code == 403


def test_preflight_from_the_app_is_answered_and_from_others_is_not(client):
    ok = client.options(
        "/v1/tts",
        headers={"Origin": APP, "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "x-voice-token,content-type"},
    )
    assert ok.status_code == 200
    assert ok.headers["access-control-allow-origin"] == APP
    assert "x-voice-token" in ok.headers["access-control-allow-headers"].lower()
    bad = client.options(
        "/v1/tts",
        headers={"Origin": "http://evil.example", "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "x-voice-token"},
    )
    assert "access-control-allow-origin" not in bad.headers


@pytest.mark.parametrize(
    "method,path",
    [("get", "/v1/voices"), ("post", "/v1/tts"), ("post", "/v1/tts/cancel"), ("post", "/v1/shutdown"), ("post", "/v1/stt/file")],
)
def test_every_route_needs_the_token(client, method, path):
    assert getattr(client, method)(path).status_code == 401


def test_a_socket_without_a_token_is_refused(client):
    with pytest.raises(WebSocketDisconnect):
        with client.websocket_connect("/v1/stt"):
            pass


def test_a_socket_with_a_wrong_token_or_origin_is_refused(client):
    with pytest.raises(WebSocketDisconnect):
        with client.websocket_connect("/v1/stt?token=wrong"):
            pass
    with pytest.raises(WebSocketDisconnect):
        with client.websocket_connect(f"/v1/stt?token={TOKEN}", headers={"origin": "http://evil.example"}):
            pass


def test_a_socket_with_the_token_and_the_apps_origin_gets_ready_after_config(client):
    with client.websocket_connect(f"/v1/stt?token={TOKEN}", headers={"origin": APP}) as ws:
        ws.send_json({"type": "config", "loop": 1, "round": 0, "sampleRate": 16000, "mode": "auto", "endSilenceMs": 1600, "hints": ["HashMap"]})
        msg = ws.receive_json()
        assert msg["type"] == "ready"
        assert msg["sampleRate"] == 16000


def test_the_token_comparison_is_constant_time_and_strict():
    assert protocol.check_token(TOKEN, TOKEN)
    assert not protocol.check_token(None, TOKEN)
    assert not protocol.check_token("", TOKEN)
    assert not protocol.check_token(TOKEN[:-1], TOKEN)
    assert not protocol.check_token(TOKEN, "")  # a service started without a token accepts nothing


def test_the_service_binds_to_loopback_only():
    assert protocol.HOST == "127.0.0.1"
    assert main.uvicorn_config(main.create_app(token=TOKEN, app_port=7373, data_dir=None, load_models=False), port=7375).host == "127.0.0.1"


def test_there_is_no_way_to_ask_for_another_host(capsys):
    with pytest.raises(SystemExit):
        main.parse_args(["--host", "0.0.0.0"])
    args = main.parse_args(["--port", "7375", "--app-port", "7373", "--parent-pid", "123"])
    assert (args.port, args.app_port, args.parent_pid) == (7375, 7373, 123)


def test_a_service_started_without_a_token_refuses_to_start():
    with pytest.raises(RuntimeError):
        main.create_app(token="", app_port=7373, data_dir=None, load_models=False)
