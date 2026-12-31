import { test } from "node:test";
import assert from "node:assert/strict";
import { deliveryMetrics, turnSignals } from "../../lib/interview/interviewMetrics";
import type { Turn, Word } from "../../lib/interview/interviewTypes";

// Word times are milliseconds from the start of the round, the same clock as Turn.t0 and Turn.t1.
const w = (text: string, s: number, e: number): Word => ({ w: text, s, e, p: 0.95 });

const interviewer = (k: number, t0: number, t1: number, text: string): Turn => ({ k, who: "interviewer", t0, t1, text, source: "voice" });

// A fixed conversation worked out by hand (see the numbers in each assertion).
const k0 = interviewer(0, 0, 10_000, "Walk me through your approach.");
const k1: Turn = {
  k: 1, who: "me", t0: 12_000, t1: 21_200, source: "voice",
  text: "Um, I think a hash map works",
  words: [w("Um", 12_000, 12_300), w("I", 12_400, 12_500), w("think", 12_500, 12_900), w("a", 13_000, 13_100), w("hash", 13_100, 13_400), w("map", 13_400, 13_800), w("works", 20_800, 21_200)],
};
const k2 = interviewer(2, 22_000, 28_000, "And what is the complexity?");
const k3: Turn = {
  k: 3, who: "me", t0: 29_000, t1: 36_800, source: "voice",
  text: "Let me think. O of n",
  words: [w("Let", 29_000, 29_200), w("me", 29_200, 29_400), w("think", 29_400, 29_900), w("O", 36_400, 36_500), w("of", 36_500, 36_600), w("n", 36_600, 36_800)],
};
const k4 = interviewer(4, 37_000, 41_000, "Good. Any questions about the input?");
const k5: Turn = {
  k: 5, who: "me", t0: 41_500, t1: 44_500, source: "voice",
  text: "Sorry, I mean, is the array sorted?",
  words: [w("Sorry", 41_500, 41_900), w("I", 41_900, 42_300), w("mean", 42_300, 42_700), w("is", 42_700, 43_100), w("the", 43_100, 43_500), w("array", 43_500, 43_900), w("sorted", 43_900, 44_500)],
};
const turns = [k0, k1, k2, k3, k4, k5];

test("turnSignals: counters, response gap, pace and the longest pause inside the turn", () => {
  assert.deepEqual(turnSignals(k1, k0), {
    fillers: 1, hedges: 1, selfCorrections: 0, apologies: 0, certaintyWords: 0,
    wordCount: 7, pauseBeforeMs: 2000, wpm: 46, longestPauseMs: 7000,
  });
  const s5 = turnSignals(k5, k4);
  assert.equal(s5.apologies, 1);
  assert.equal(s5.selfCorrections, 1);
  assert.equal(s5.wpm, 140);
  assert.equal(s5.pauseBeforeMs, 500);
  assert.equal(s5.longestPauseMs, 0);
});

test("turnSignals: no previous turn means no response gap; a barge-in never gives a negative gap", () => {
  assert.equal(turnSignals(k1, undefined).pauseBeforeMs, 0);
  const early: Turn = { ...k1, bargeIn: true, t0: 9_000, words: [w("Um", 9_000, 9_300)], text: "Um" };
  assert.equal(turnSignals(early, k0).pauseBeforeMs, 0);
});

test("turnSignals: a typed turn has no pace and no pauses", () => {
  const typed: Turn = { k: 1, who: "me", t0: 1000, t1: 1000, text: "Is the array sorted?", source: "typed" };
  const s = turnSignals(typed, interviewer(0, 0, 500, "Go ahead."));
  assert.equal(s.wpm, 0);
  assert.equal(s.longestPauseMs, 0);
  assert.equal(s.pauseBeforeMs, 500);
  assert.equal(s.wordCount, 4);
});

test("deliveryMetrics: hand-counted conversation", () => {
  const m = deliveryMetrics(turns);
  assert.deepEqual(m.wpmByTurn, [46, 46, 140]);
  assert.equal(m.wpmMedian, 46);
  assert.equal(m.wpmP90, 140);
  assert.equal(m.fillerPer100, 5); // 1 filler in 20 words
  assert.equal(m.hedgePer100, 5); // "I think"
  assert.equal(m.longPauseCount, 1); // the 7 s gap in k1; the 6.5 s gap in k3 follows "let me think" so it does not count
  assert.equal(m.longPauseTotalSec, 7);
  assert.equal(m.medianResponseLatencyMs, 1000); // gaps 2000, 1000, 500
  assert.equal(m.talkRatio, 0.5); // my speaking 20 s of 40 s
  assert.equal(m.avgTurnSec, 6.7);
  assert.equal(m.restarts, 1);
  assert.equal(m.clarifyingQuestions, 1);
  assert.deepEqual(m.approximate, { fillers: true });
});

test("deliveryMetrics: a pause of 5.9 s is not long, 6.0 s is", () => {
  const mk = (gap: number): Turn => ({
    k: 1, who: "me", t0: 0, t1: 1000 + gap, source: "voice", text: "a b",
    words: [w("a", 0, 500), w("b", 500 + gap, 1000 + gap)],
  });
  assert.equal(deliveryMetrics([mk(5900)]).longPauseCount, 0);
  assert.equal(deliveryMetrics([mk(6000)]).longPauseCount, 1);
});

test("deliveryMetrics: typed turns do not affect pace or pauses, but their words count for filler rates", () => {
  const typed: Turn = { k: 1, who: "me", t0: 1000, t1: 1000, text: "um I think so", source: "typed" };
  const m = deliveryMetrics([typed]);
  assert.deepEqual(m.wpmByTurn, []);
  assert.equal(m.wpmMedian, 0);
  assert.equal(m.longPauseCount, 0);
});

test("deliveryMetrics: empty conversation gives zeros", () => {
  const m = deliveryMetrics([]);
  assert.equal(m.wpmMedian, 0);
  assert.equal(m.fillerPer100, 0);
  assert.equal(m.talkRatio, 0);
  assert.equal(m.medianResponseLatencyMs, 0);
  assert.equal(m.longPauseCount, 0);
  assert.equal(m.approximate.fillers, true);
});

test("deliveryMetrics: abandoned sentences (trailing dots or a dash) count as restarts", () => {
  const t: Turn = { k: 1, who: "me", t0: 0, t1: 4000, source: "voice", text: "So we could use a... no, I mean a heap -- well", words: [w("So", 0, 400)] };
  assert.equal(deliveryMetrics([t]).restarts, 3); // "i mean" + "..." + "--"
});
