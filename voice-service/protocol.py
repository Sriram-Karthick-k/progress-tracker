"""Message types, constants and the token and origin rules of the voice service.

Contract: specs/001-interview-module/contracts/voice-service.md. Nothing here touches the network or the models,
so it is safe to import anywhere (tests, setup scripts).
"""
from __future__ import annotations

import hmac
import re

VERSION = "1.0.0"

# The service listens on this PC only. There is deliberately no option to change the host.
HOST = "127.0.0.1"
DEFAULT_PORT = 7375
DEFAULT_APP_PORT = 7373

TOKEN_HEADER = "X-Voice-Token"
TOKEN_QUERY = "token"

SAMPLE_RATE = 16000
FRAME_MS_IN = 20  # what the browser sends
FRAME_BYTES_IN = SAMPLE_RATE * FRAME_MS_IN // 1000 * 2  # 640 bytes

END_SILENCE_MIN_MS = 800
END_SILENCE_MAX_MS = 4000
END_SILENCE_DEFAULT_MS = 1600
PHRASE_GAP_MS = 400
MAX_TURN_MS = 5 * 60 * 1000
CLIENT_GONE_MS = 10_000  # an open turn is closed with reason "timeout" this long after the client left

TTS_TEXT_MAX = 600

# r<round>-t<turn>.wav, nothing else is ever served or written
AUDIO_NAME_RE = re.compile(r"^r\d{1,2}-t\d{1,4}\.wav$")

# --- WebSocket messages --------------------------------------------------------------------------------
# client to server
C_CONFIG = "config"
C_TURN_BEGIN = "turn.begin"
C_TURN_END = "turn.end"
C_TURN_CANCEL = "turn.cancel"
C_ECHO_FLOOR = "echo.floor"
C_SPEAKING = "interviewer.speaking"  # the page tells the service when the interviewer's audio starts and stops
C_PING = "ping"

# server to client
S_READY = "ready"
S_LEVEL = "level"
S_SPEECH_START = "speech.start"
S_PHRASE = "phrase"
S_SILENCE = "silence"
S_TURN_END = "turn.end"
S_BARGE_IN = "bargein"
S_BUSY = "busy"
S_ERROR = "error"
S_PONG = "pong"

TURN_END_REASONS = ("silence", "ptt", "button", "timeout")


def allowed_origins(app_port: int) -> list[str]:
    """The only pages that may call the service: the app on localhost, on its port, over plain http."""
    return [f"http://localhost:{app_port}", f"http://127.0.0.1:{app_port}", f"http://[::1]:{app_port}"]


def origin_ok(origin: str | None, app_port: int) -> bool:
    """No Origin header (not a browser, for example a test script on this PC) is allowed; any other value must match exactly."""
    if origin is None:
        return True
    return origin in allowed_origins(app_port)


def check_token(supplied: str | None, expected: str) -> bool:
    """Constant-time compare. A service started without a token accepts nothing."""
    if not expected or not supplied:
        return False
    return hmac.compare_digest(supplied.encode("utf-8"), expected.encode("utf-8"))


def clamp(value: int, lo: int, hi: int) -> int:
    return max(lo, min(hi, value))
