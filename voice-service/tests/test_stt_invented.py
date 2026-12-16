"""Whisper making up words after the speech has ended (stt.py).

Seen in a real interview: "which has" was followed by "O of n log n log n log n ..." 450 times, from a 3 second clip, and the
decode took 20 seconds. These tests need no model: the cleaning is plain list work, and the settings are checked on a fake one.
"""
from __future__ import annotations

from types import SimpleNamespace

import numpy as np

import stt
from stt import Transcriber, clean_words, collapse_repeats, drop_invented


def w(word: str, s: int, e: int, p: float = 0.9) -> dict:
    return {"raw": " " + word, "w": word, "s": s, "e": e, "p": p}


def spoken(text: str, start: int = 0, each: int = 300) -> list[dict]:
    return [w(x, start + i * each, start + (i + 1) * each) for i, x in enumerate(text.split())]


def said(words: list[dict]) -> str:
    return " ".join(x["w"] for x in words)


# ---- words with no sound behind them -----------------------------------------------------------------------------

def test_a_long_run_of_words_with_no_length_is_dropped_and_the_real_words_stay():
    real = spoken("uh meeting array which has")  # 0 to 1500 ms
    made_up = [w("log" if i % 2 else "n", 1500, 1500, 0.02 * i) for i in range(30)]
    assert said(drop_invented(real + made_up, audio_ms=3000)) == "uh meeting array which has"


def test_words_that_start_after_the_clip_ended_are_dropped_even_when_there_are_few():
    real = spoken("so I would use a hash map")
    after = [w("thank", 2100, 2300), w("you", 2300, 2500)]  # the clip is 2.1 s long
    assert said(drop_invented(real + after, audio_ms=2100)) == "so I would use a hash map"


def test_a_single_very_short_word_in_the_middle_is_kept():
    words = spoken("it is") + [w("a", 600, 600)] + spoken("good plan", start=600)
    assert said(drop_invented(words, audio_ms=5000)) == "it is a good plan"
    assert said(drop_invented(spoken("yes"), audio_ms=300)) == "yes"  # a one word answer fills the clip


def test_nothing_is_dropped_from_ordinary_speech():
    words = spoken("walk me through what happens when two keys land in the same bucket")
    assert drop_invented(words, audio_ms=4000) == words


# ---- loops that do have times ------------------------------------------------------------------------------------

def test_a_group_of_words_repeated_many_times_is_cut_back():
    many = spoken("which has O of n") + [w(x, 1500 + i * 100, 1600 + i * 100) for i, x in enumerate(("log n " * 40).split())]
    assert said(collapse_repeats(many)) == "which has O of n log n log n"


def test_a_phrase_said_a_few_times_is_not_a_loop():
    words = spoken("it is n log n and then n log n again and n log n at worst")
    assert collapse_repeats(words) == words
    five = spoken("no no no no no")
    assert collapse_repeats(five) == five  # five is not six


def test_repeats_are_found_whatever_the_size_of_the_group_and_wherever_it_is():
    group = "and then we retry"
    tokens = ("first we try " + (group + " ") * 7 + "so that is it").split()
    out = collapse_repeats([w(x, i * 100, i * 100 + 90) for i, x in enumerate(tokens)])
    assert said(out) == "first we try and then we retry and then we retry so that is it"


def test_collapse_ends_on_short_and_empty_lists():
    assert collapse_repeats([]) == []
    assert collapse_repeats(spoken("hi")) == spoken("hi")
    assert collapse_repeats([w("...", 0, 10)]) == [w("...", 0, 10)]  # a word with no letters is never a group


def test_clean_words_does_both():
    real = spoken("which has")
    invented = [w(x, 600, 600) for x in ("O of n " + "log n " * 50).split()]
    assert said(clean_words(real + invented, audio_ms=900)) == "which has"


# ---- what is asked of Whisper ------------------------------------------------------------------------------------

class FakeTokenizer:
    def encode(self, text, add_special_tokens=True):
        return SimpleNamespace(ids=text.split())  # one token per word is enough to count


class FakeModel:
    max_length = 448
    hf_tokenizer = FakeTokenizer()

    def __init__(self, segments=()):
        self.calls: list[dict] = []
        self.segments = list(segments)

    def transcribe(self, audio, **kw):
        self.calls.append(kw)
        return iter(self.segments), None


def loaded(model: FakeModel) -> Transcriber:
    t = Transcriber()
    t._model = model
    t.loaded = True
    return t


def audio(seconds: float) -> np.ndarray:
    return (np.random.default_rng(1).standard_normal(int(seconds * 16000)) * 0.05).astype(np.float32)


def test_the_hints_go_in_the_prompt_only_never_as_hotwords():
    m = FakeModel()
    loaded(m).transcribe(audio(2.0), ["hash map", "O of n log n"])
    kw = m.calls[0]
    assert "hotwords" not in kw
    assert "O of n log n" in kw["initial_prompt"] and "hash map" in kw["initial_prompt"]


def test_a_short_clip_may_only_produce_a_few_tokens_and_a_long_one_more():
    m = FakeModel()
    t = loaded(m)
    t.transcribe(audio(3.0), ["hash map"])
    t.transcribe(audio(20.0), ["hash map"])
    short, long_ = m.calls[0]["max_new_tokens"], m.calls[1]["max_new_tokens"]
    assert short == int(3.0 * stt.TOKENS_PER_SEC) + stt.MIN_NEW_TOKENS
    assert short < long_ <= 448


def test_the_prompt_and_the_new_tokens_always_fit_in_the_models_448():
    m = FakeModel()
    t = loaded(m)
    hints = [f"project name number {i}" for i in range(40)]  # as many hints as the page ever sends
    t.transcribe(audio(25.0), hints)
    prompt_tokens = len(m.calls[0]["initial_prompt"].split())
    new = m.calls[0].get("max_new_tokens")
    assert new is None or prompt_tokens + new + stt.SPECIAL_TOKENS <= 448


def test_a_made_up_tail_in_the_result_is_removed_from_the_text_and_the_words():
    real = [SimpleNamespace(word=" uh,", start=0.0, end=0.3, probability=0.9), SimpleNamespace(word=" which", start=0.3, end=0.7, probability=0.9), SimpleNamespace(word=" has", start=0.7, end=1.0, probability=0.9)]
    fake = [SimpleNamespace(word=" log" if i % 2 else " n", start=1.0, end=1.0, probability=0.9) for i in range(40)]
    seg = SimpleNamespace(text=" uh, which has" + " n log" * 20, words=real + fake, avg_logprob=-0.2, no_speech_prob=0.01)
    res = loaded(FakeModel([seg])).transcribe(audio(1.2), [], t_offset_ms=5000)
    assert res is not None
    assert res.text == "uh, which has"
    assert [x["w"] for x in res.words] == ["uh,", "which", "has"]
    assert res.words[0]["s"] == 5000  # the offset is still added


def test_a_clip_with_only_made_up_words_gives_nothing():
    fake = [SimpleNamespace(word=" n" if i % 2 else " log", start=0.5, end=0.5, probability=0.9) for i in range(40)]
    seg = SimpleNamespace(text=" log n" * 20, words=fake, avg_logprob=-0.2, no_speech_prob=0.01)
    assert loaded(FakeModel([seg])).transcribe(audio(0.6), []) is None


def test_an_ordinary_result_is_left_exactly_as_it_was():
    words = [SimpleNamespace(word=" Okay,", start=0.0, end=0.4, probability=0.9), SimpleNamespace(word=" so", start=0.4, end=0.6, probability=0.9)]
    seg = SimpleNamespace(text=" Okay, so", words=words, avg_logprob=-0.2, no_speech_prob=0.01)
    res = loaded(FakeModel([seg])).transcribe(audio(1.0), [])
    assert res.text == "Okay, so"
    assert [x["w"] for x in res.words] == ["Okay,", "so"]
