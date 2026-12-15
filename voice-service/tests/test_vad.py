"""T026: cutting the microphone stream into phrases and turns (vad.py)."""
from __future__ import annotations

import numpy as np
import pytest

from conftest import frames_20ms, read_pcm16
from vad import FRAME_MS, TurnSegmenter, VadConfig


def run(pcm: bytes, cfg: VadConfig, tail_silence_ms: int = 0, chunk=frames_20ms):
    seg = TurnSegmenter(cfg)
    events = []
    for f in chunk(pcm):
        events += seg.feed(f)
    if tail_silence_ms:
        events += seg.feed(bytes(int(16 * tail_silence_ms) * 2))
    events += seg.flush()
    return events


def kinds(events, type_):
    return [e for e in events if e["type"] == type_]


def test_default_end_silence_is_in_the_allowed_range():
    assert 800 <= VadConfig().end_silence_ms <= 4000
    assert VadConfig().phrase_gap_ms == 400


def test_end_silence_outside_the_range_is_clamped():
    assert VadConfig(end_silence_ms=100).clamped().end_silence_ms == 800
    assert VadConfig(end_silence_ms=99_000).clamped().end_silence_ms == 4000
    assert VadConfig(end_silence_ms=1600).clamped().end_silence_ms == 1600


def test_pure_silence_emits_nothing_but_levels():
    events = run(read_pcm16("silence.wav"), VadConfig())
    assert [e for e in events if e["type"] not in ("level",)] == []


def test_low_noise_emits_nothing():
    rng = np.random.default_rng(1)
    noise = (rng.normal(0, 0.004, 16000 * 4) * 32767).astype(np.int16).tobytes()
    events = run(noise, VadConfig())
    assert [e for e in events if e["type"] != "level"] == []


def test_phrases_are_cut_at_the_pauses():
    events = run(read_pcm16("pauses.wav"), VadConfig(end_silence_ms=4000))
    phrases = kinds(events, "phrase")
    assert len(phrases) >= 3  # three sentences with pauses of 1 to 3 seconds between them
    for p in phrases:
        assert p["t1"] - p["t0"] > 500  # a real stretch of speech, not a blip
        assert len(p["audio"]) > 0.5 * 16000
    # in order, not overlapping
    assert all(a["t1"] <= b["t0"] for a, b in zip(phrases, phrases[1:]))
    assert [p["id"] for p in phrases] == list(range(len(phrases)))


def test_a_long_end_silence_keeps_one_turn_across_the_pauses():
    events = run(read_pcm16("pauses.wav"), VadConfig(end_silence_ms=4000), tail_silence_ms=4500)
    ends = kinds(events, "turn.end")
    assert len(ends) == 1
    assert ends[0]["reason"] == "silence"
    assert len(kinds(events, "speech.start")) == 1
    assert len(kinds(events, "phrase")) >= 3


def test_the_turn_ends_after_the_configured_silence():
    short = run(read_pcm16("pauses.wav"), VadConfig(end_silence_ms=1600), tail_silence_ms=2000)
    mid = run(read_pcm16("pauses.wav"), VadConfig(end_silence_ms=2500), tail_silence_ms=3000)
    # the gaps in the clip are about 2.1 s and 3.4 s: 1.6 s splits at both, 2.5 s only at the longer one
    assert len(kinds(short, "turn.end")) == 3
    assert len(kinds(mid, "turn.end")) == 2
    assert all(e["reason"] == "silence" for e in kinds(short, "turn.end"))


def test_turn_end_waits_for_the_full_silence():
    seg = TurnSegmenter(VadConfig(end_silence_ms=3000))
    pcm = read_pcm16("clip_10s.wav")
    events = []
    for f in frames_20ms(pcm):
        events += seg.feed(f)
    # the clip ends with about 0.7 s of silence: no turn end yet
    assert kinds(events, "turn.end") == []
    events = seg.feed(bytes(int(16 * 1500) * 2))
    assert kinds(events, "turn.end") == []  # about 2.2 s of silence in all is not enough for 3.0 s
    events = seg.feed(bytes(int(16 * 1000) * 2))
    assert len(kinds(events, "turn.end")) == 1


def test_turn_end_carries_the_audio_and_times():
    events = run(read_pcm16("clip_10s.wav"), VadConfig(end_silence_ms=1200), tail_silence_ms=1500)
    (end,) = kinds(events, "turn.end")
    assert end["t1"] > end["t0"]
    assert 8000 < end["duration_ms"] < 14000
    assert len(end["audio"]) > 8 * 16000
    assert end["turn"] == kinds(events, "speech.start")[0]["turn"]


def test_silence_events_count_up_inside_an_open_turn():
    events = run(read_pcm16("pauses.wav"), VadConfig(end_silence_ms=4000))
    sil = kinds(events, "silence")
    assert sil and all(e["ms"] >= 500 for e in sil)
    assert max(e["ms"] for e in sil) >= 2000


def test_chunk_sizes_do_not_matter():
    pcm = read_pcm16("pauses.wav")

    def odd(p):
        for i in range(0, len(p), 997):  # an odd number of bytes: splits samples across chunks
            yield p[i : i + 997]

    a = run(pcm, VadConfig(end_silence_ms=1600), tail_silence_ms=2000)
    b = run(pcm, VadConfig(end_silence_ms=1600), tail_silence_ms=2000, chunk=odd)
    assert [(e["type"], e.get("turn")) for e in kinds(a, "phrase") + kinds(a, "turn.end")] == [
        (e["type"], e.get("turn")) for e in kinds(b, "phrase") + kinds(b, "turn.end")
    ]


def test_push_to_talk_opens_and_closes_by_command_not_by_silence():
    cfg = VadConfig(mode="ptt", end_silence_ms=800)
    seg = TurnSegmenter(cfg)
    events = []
    seg.begin_turn(7)
    for f in frames_20ms(read_pcm16("pauses.wav")):
        events += seg.feed(f)
    assert kinds(events, "turn.end") == []  # 2 and 3 second silences did not end it
    events += seg.end_turn("ptt")
    (end,) = kinds(events, "turn.end")
    assert end["turn"] == 7 and end["reason"] == "ptt"
    assert len(kinds(events, "phrase")) >= 3


def test_push_to_talk_ignores_sound_outside_a_turn():
    seg = TurnSegmenter(VadConfig(mode="ptt"))
    events = []
    for f in frames_20ms(read_pcm16("clip_10s.wav")):
        events += seg.feed(f)
    assert [e for e in events if e["type"] != "level"] == []


def test_cancel_throws_the_open_turn_away():
    seg = TurnSegmenter(VadConfig())
    events = []
    for f in list(frames_20ms(read_pcm16("clip_10s.wav")))[:200]:
        events += seg.feed(f)
    assert kinds(events, "speech.start")
    seg.cancel_turn()
    assert kinds(seg.flush(), "turn.end") == []


def test_a_turn_number_from_the_client_is_used_then_counts_on():
    seg = TurnSegmenter(VadConfig(end_silence_ms=1200))
    seg.begin_turn(5)
    events = []
    for f in frames_20ms(read_pcm16("clip_10s.wav")):
        events += seg.feed(f)
    events += seg.feed(bytes(int(16 * 1500) * 2))
    assert kinds(events, "speech.start")[0]["turn"] == 5
    events = []
    for f in frames_20ms(read_pcm16("clip_10s.wav")):
        events += seg.feed(f)
    assert kinds(events, "speech.start")[0]["turn"] == 6


def test_barge_in_needs_speech_clearly_above_the_echo_floor():
    clip = read_pcm16("clip_10s.wav")

    def go(echo_floor):
        seg = TurnSegmenter(VadConfig(echo_floor=echo_floor))
        seg.set_interviewer_speaking(True)
        out = []
        for f in frames_20ms(clip):
            out += seg.feed(f)
        return out

    loud_echo = go(echo_floor=0.5)  # the floor is louder than the speech: this is just the speaker leaking back
    assert kinds(loud_echo, "bargein") == []
    quiet_room = go(echo_floor=0.001)
    assert len(kinds(quiet_room, "bargein")) == 1
    assert kinds(quiet_room, "speech.start")  # a barge-in opens the turn


def test_frame_length_is_32_ms():
    assert FRAME_MS == 32
