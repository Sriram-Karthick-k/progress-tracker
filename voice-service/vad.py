"""Voice activity detection and turn segmentation.

The browser streams 16 kHz mono 16-bit audio. This module watches it 32 ms at a time with the Silero model that
ships inside faster-whisper (no extra download) and turns it into events:

  speech.start   voice detected, a turn is open
  phrase         a stretch of speech cut at a pause of about 400 ms, ready to be decoded (float32 audio)
  silence        500 ms steps of silence inside an open turn (the page shows the "still listening" ring)
  turn.end       the whole turn (int16 audio), after the configured end-of-turn silence, on command, or on timeout
  bargein        speech clearly above the echo floor while the interviewer was speaking
  level          about 10 per second, for the level ring

Everything is driven by the audio itself (frame counting), never by the wall clock, so the same clip always gives the
same events. Times are milliseconds: `speech.start.t` and `turn.end.t0/t1` count from the start of the stream;
`phrase.t0/t1` count from the start of the turn's audio (which includes a short lead-in before the first word).
"""
from __future__ import annotations

from collections import deque
from dataclasses import dataclass, replace
from typing import Callable

import numpy as np

from protocol import (
    END_SILENCE_DEFAULT_MS,
    END_SILENCE_MAX_MS,
    END_SILENCE_MIN_MS,
    MAX_TURN_MS,
    PHRASE_GAP_MS,
    SAMPLE_RATE,
    clamp,
)

FRAME_SAMPLES = 512  # Silero takes 512 samples at 16 kHz
FRAME_MS = FRAME_SAMPLES * 1000 // SAMPLE_RATE  # 32
FRAME_BYTES = FRAME_SAMPLES * 2
_CONTEXT = 64  # the model also sees the last 64 samples of the previous frame

LEAD_IN_FRAMES = 4  # silence kept in front of a phrase so Whisper does not start mid-word
TRAIL_FRAMES = 5  # silence kept behind a phrase
TURN_TAIL_FRAMES = 9  # silence kept at the end of a turn's saved audio (about 0.3 s)
SILENCE_STEP_MS = 500
LEVEL_EVERY_FRAMES = 3
MAX_PHRASE_MS = 25_000  # Whisper reads 30 s windows; never hand it more than this in one go


class SileroStream:
    """Speech probability for one stream, frame by frame, with the model's recurrent state kept between calls."""

    def __init__(self) -> None:
        from faster_whisper.vad import get_vad_model

        self._session = get_vad_model().session
        self.reset()

    def reset(self) -> None:
        self._h = np.zeros((1, 1, 128), dtype=np.float32)
        self._c = np.zeros((1, 1, 128), dtype=np.float32)
        self._ctx = np.zeros(_CONTEXT, dtype=np.float32)

    def __call__(self, frame: np.ndarray) -> float:
        x = np.concatenate([self._ctx, frame])[None, :]
        out, self._h, self._c = self._session.run(None, {"input": x, "h": self._h, "c": self._c})
        self._ctx = frame[-_CONTEXT:].copy()
        return float(np.ravel(out)[0])


@dataclass
class VadConfig:
    mode: str = "auto"  # "auto": the first speech opens a turn and silence closes it; "ptt": the page opens and closes it
    end_silence_ms: int = END_SILENCE_DEFAULT_MS
    phrase_gap_ms: int = PHRASE_GAP_MS
    speech_on: float = 0.5
    speech_off: float = 0.35  # hysteresis: once speaking, stay speaking until the probability drops below this
    min_speech_ms: int = 96  # shorter blips never open a turn
    pre_roll_ms: int = 256  # audio kept from before the first detected speech frame
    max_turn_ms: int = MAX_TURN_MS
    echo_floor: float = 0.0  # loudness (rms 0 to 1) of the interviewer's own voice in the microphone, from the lobby test

    def clamped(self) -> "VadConfig":
        return replace(self, end_silence_ms=clamp(int(self.end_silence_ms), END_SILENCE_MIN_MS, END_SILENCE_MAX_MS))


Event = dict


class _Phrase:
    def __init__(self, start_frame: int) -> None:
        self.start = start_frame  # frame index of the first kept frame
        self.frames: list[np.ndarray] = []
        self.has_speech = False


class _Turn:
    def __init__(self, k: int, a0: int, announced: bool) -> None:
        self.k = k
        self.a0 = a0  # frame index where the saved audio starts
        self.frames: list[np.ndarray] = []
        self.last_speech = a0 - 1  # frame index of the last speech frame
        self.silence_frames = 0
        self.silence_steps = 0
        self.phrase_id = 0
        self.phrase = _Phrase(a0)
        self.announced = announced


class TurnSegmenter:
    """Feed it microphone bytes, it returns events. One instance per WebSocket."""

    def __init__(self, config: VadConfig | None = None, prob_fn: Callable[[np.ndarray], float] | None = None) -> None:
        self.cfg = (config or VadConfig()).clamped()
        self._prob = prob_fn or SileroStream()
        self._buf = bytearray()
        self._idx = 0  # index of the next frame
        self._pre: deque[np.ndarray] = deque(maxlen=max(1, self.cfg.pre_roll_ms // FRAME_MS))
        self._run = 0  # consecutive speech frames while no turn is open
        self._speaking = False
        self._turn: _Turn | None = None
        self._next_k: int | None = None
        self._last_k = -1
        self._interviewer_speaking = False
        self._echo_floor = self.cfg.echo_floor
        self._level_sq = 0.0
        self._level_n = 0

    @property
    def open_turn(self) -> int | None:
        """Number of the turn that is open right now, if any."""
        return self._turn.k if self._turn else None

    # ---- control from the page -------------------------------------------------------------------------

    def begin_turn(self, k: int | None = None) -> None:
        """The page says which turn number comes next. In push-to-talk mode this also opens the turn now."""
        if self._turn is not None:
            return
        if k is not None:
            self._next_k = k
        if self.cfg.mode == "ptt":
            self._open(self._idx - len(self._pre), announced=False)

    def end_turn(self, reason: str) -> list[Event]:
        """Finish the open turn now (push-to-talk released, 'I'm done', timeout)."""
        return self._close(reason) if self._turn is not None else []

    def cancel_turn(self) -> None:
        """Throw away the open turn without any event. Its number is used again by the next turn."""
        if self._turn is not None:
            self._next_k = self._turn.k
            self._turn = None
            self._pre.clear()
            self._run = 0

    def flush(self) -> list[Event]:
        """The stream is over: close whatever is open (reason 'timeout')."""
        return self._close("timeout") if self._turn is not None else []

    def set_interviewer_speaking(self, speaking: bool) -> None:
        self._interviewer_speaking = speaking
        self._run = 0

    def set_echo_floor(self, rms: float) -> None:
        self._echo_floor = max(0.0, float(rms))

    # ---- audio in --------------------------------------------------------------------------------------

    def feed(self, pcm: bytes) -> list[Event]:
        """Any number of bytes of 16 kHz mono s16le audio; partial frames wait for the next call."""
        self._buf += pcm
        events: list[Event] = []
        while len(self._buf) >= FRAME_BYTES:
            frame = np.frombuffer(bytes(self._buf[:FRAME_BYTES]), dtype="<i2").copy()
            del self._buf[:FRAME_BYTES]
            self._frame(frame, events)
        return events

    # ---- internals -------------------------------------------------------------------------------------

    def _barge_rms(self) -> float:
        return max(0.015, self._echo_floor * 1.8)

    def _alloc_k(self) -> int:
        k = self._next_k if self._next_k is not None else self._last_k + 1
        self._next_k = None
        return k

    def _open(self, a0: int, announced: bool) -> _Turn:
        turn = _Turn(self._alloc_k(), max(0, a0), announced)
        turn.frames = list(self._pre)[-(self._idx - turn.a0) :] if self._idx > turn.a0 else []
        turn.phrase.frames = list(turn.frames)
        self._turn = turn
        return turn

    def _frame(self, frame: np.ndarray, events: list[Event]) -> None:
        idx = self._idx
        self._idx += 1
        f = frame.astype(np.float32) / 32768.0
        p = self._prob(f)
        speech = p >= self.cfg.speech_on or (self._speaking and p >= self.cfg.speech_off)
        self._speaking = speech
        rms = float(np.sqrt(np.mean(f * f)))

        self._level_sq += rms * rms
        self._level_n += 1
        if self._level_n >= LEVEL_EVERY_FRAMES:
            events.append({"type": "level", "rms": round(float(np.sqrt(self._level_sq / self._level_n)), 4), "speaking": speech})
            self._level_sq = 0.0
            self._level_n = 0

        turn = self._turn
        if turn is None:
            self._pre.append(frame)
            if self.cfg.mode == "ptt":
                return  # sound outside a push-to-talk turn is ignored
            gate = rms >= self._barge_rms() if self._interviewer_speaking else True
            self._run = self._run + 1 if (speech and gate) else 0
            if self._run * FRAME_MS >= self.cfg.min_speech_ms:
                onset = idx - self._run + 1
                t = onset * FRAME_MS
                a0 = idx - len(self._pre) + 1
                opened = self._open(a0, announced=True)
                if self._interviewer_speaking:
                    events.append({"type": "bargein", "turn": opened.k, "t": t})
                events.append({"type": "speech.start", "turn": opened.k, "t": t})
                opened.last_speech = idx
                opened.phrase.has_speech = True
                self._run = 0
            return

        # --- a turn is open
        turn.frames.append(frame)
        turn.phrase.frames.append(frame)
        if speech:
            turn.silence_frames = 0
            turn.silence_steps = 0
            turn.last_speech = idx
            turn.phrase.has_speech = True
            if not turn.announced:
                turn.announced = True
                events.append({"type": "speech.start", "turn": turn.k, "t": idx * FRAME_MS})
        else:
            turn.silence_frames += 1

        sil_ms = turn.silence_frames * FRAME_MS

        if not turn.phrase.has_speech:
            # leading silence of the next phrase: keep only a short lead-in
            if len(turn.phrase.frames) > LEAD_IN_FRAMES:
                turn.phrase.frames = turn.phrase.frames[-LEAD_IN_FRAMES:]
            turn.phrase.start = idx - len(turn.phrase.frames) + 1
        elif sil_ms >= self.cfg.phrase_gap_ms:
            self._close_phrase(turn, events, trim=True)
        elif len(turn.phrase.frames) * FRAME_MS >= MAX_PHRASE_MS:
            self._close_phrase(turn, events, trim=False)

        if sil_ms >= SILENCE_STEP_MS and sil_ms // SILENCE_STEP_MS > turn.silence_steps:
            turn.silence_steps = sil_ms // SILENCE_STEP_MS
            events.append({"type": "silence", "turn": turn.k, "ms": turn.silence_steps * SILENCE_STEP_MS})

        if self.cfg.mode == "auto" and sil_ms >= self.cfg.end_silence_ms:
            events += self._close("silence")
        elif (idx + 1 - turn.a0) * FRAME_MS >= self.cfg.max_turn_ms:
            events += self._close("timeout")

    def _close_phrase(self, turn: _Turn, events: list[Event], trim: bool) -> None:
        frames = turn.phrase.frames
        if trim and turn.silence_frames > TRAIL_FRAMES:
            frames = frames[: len(frames) - (turn.silence_frames - TRAIL_FRAMES)]
        if frames and turn.phrase.has_speech:
            audio = np.concatenate(frames).astype(np.float32) / 32768.0
            t0 = (turn.phrase.start - turn.a0) * FRAME_MS
            events.append(
                {
                    "type": "phrase",
                    "turn": turn.k,
                    "id": turn.phrase_id,
                    "audio": audio,
                    "t0": t0,
                    "t1": t0 + len(audio) * 1000 // SAMPLE_RATE,
                }
            )
            turn.phrase_id += 1
        next_start = turn.phrase.start + len(turn.phrase.frames)
        turn.phrase = _Phrase(next_start)

    def _close(self, reason: str) -> list[Event]:
        turn = self._turn
        assert turn is not None
        events: list[Event] = []
        if turn.phrase.has_speech:
            self._close_phrase(turn, events, trim=True)
        keep_until = turn.last_speech + 1 + TURN_TAIL_FRAMES - turn.a0
        frames = turn.frames[: max(0, min(len(turn.frames), keep_until))]
        audio = np.concatenate(frames) if frames else np.zeros(0, dtype=np.int16)
        t0 = turn.a0 * FRAME_MS
        t1 = (turn.last_speech + 1) * FRAME_MS
        events.append(
            {
                "type": "turn.end",
                "turn": turn.k,
                "reason": reason,
                "audio": audio,
                "t0": t0,
                "t1": max(t0, t1),
                "duration_ms": max(0, t1 - t0),
            }
        )
        self._last_k = turn.k
        self._turn = None
        self._pre.clear()
        self._run = 0
        self._speaking = False
        return events
