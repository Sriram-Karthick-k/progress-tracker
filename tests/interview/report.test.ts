import { test } from "node:test";
import assert from "node:assert/strict";
import { buildLoopReport, deliveryNotes, effectiveLabel, emotionSummary, normalisedWeights, overallScore } from "../../lib/interview/interviewReport";
import type { LoopSummaryOutput } from "../../lib/interview/interviewValidate";
import { ACTIONS_COUNT, verdictFor, type AffectSample, type Round, type RoundScore } from "../../lib/interview/interviewTypes";
import { NOW, makeRound, turn } from "./fixtures";

const score = (overall: number, actions: string[] = ["a1", "a2", "a3"]): RoundScore => ({ dimensions: [], overall, verdict: verdictFor(overall), strengths: ["s"], improvements: ["i"], actions });
const sample = (k: number, label: AffectSample["label"], over: Partial<AffectSample> = {}): AffectSample => ({ k, label, valence: 0, arousal: 0.5, certainty: 0.6, evidence: ["x"], context: "", override: null, ...over });
const scored = (i: number, type: "dsa" | "lld" | "hld" | "final", overall: number, over: Partial<Round> = {}) => makeRound(i, type, { status: "done", score: score(overall), analysis: "done", ...over });
const summary = (over: Partial<LoopSummaryOutput> = {}): LoopSummaryOutput => ({ kind: "loop-summary", summary: "A steady loop.", actions: ["one", "two", "three"], emotionNotes: [], moments: [], ...over });

test("weights are renormalised for the round types that were taken and always add up to 100", () => {
  assert.deepEqual(normalisedWeights(["dsa", "lld", "hld", "final"]), { dsa: 30, lld: 20, hld: 30, final: 20 });
  assert.deepEqual(normalisedWeights(["dsa", "hld"]), { dsa: 50, hld: 50 });
  assert.deepEqual(normalisedWeights(["dsa", "final"]), { dsa: 60, final: 40 });
  assert.deepEqual(normalisedWeights(["lld"]), { lld: 100 });
  assert.deepEqual(normalisedWeights([]), {});
  for (const types of [["lld", "hld", "final"], ["dsa", "lld", "final"], ["lld", "final"]] as const) {
    const w = normalisedWeights([...types]);
    assert.equal(Object.values(w).reduce((a, b) => a + b, 0), 100);
  }
});

test("two rounds of the same type count once in the weights and are averaged in the score", () => {
  assert.deepEqual(normalisedWeights(["dsa", "dsa", "hld"]), { dsa: 50, hld: 50 });
  assert.equal(overallScore([scored(0, "dsa", 80), scored(1, "dsa", 60), scored(2, "hld", 50)]), 60); // dsa = 70, hld = 50, half each
});

test("the overall score uses the weights of the rounds taken and stays within 0 to 100", () => {
  assert.equal(overallScore([scored(0, "dsa", 80), scored(1, "hld", 60)]), 70);
  assert.equal(overallScore([scored(0, "dsa", 100), scored(1, "lld", 100), scored(2, "hld", 100), scored(3, "final", 100)]), 100);
  assert.equal(overallScore([scored(0, "dsa", 0)]), 0);
  assert.equal(overallScore([scored(0, "dsa", 150)]), 100); // never beyond the range, whatever came in
  assert.equal(overallScore([]), 0);
});

test("a round without a score, or a skipped one, is left out of the weights", () => {
  const unscored = makeRound(1, "hld", { status: "done", analysis: "failed" });
  const skipped = makeRound(2, "lld", { status: "skipped" });
  assert.equal(overallScore([scored(0, "dsa", 72), unscored, skipped]), 72);
  const report = buildLoopReport({ rounds: [scored(0, "dsa", 72), unscored, skipped], summary: summary(), model: "sonnet", now: NOW });
  assert.deepEqual(report.weights, { dsa: 100 });
});

test("the emotion that counts is my correction when there is one", () => {
  assert.equal(effectiveLabel(sample(1, "anxious")), "anxious");
  assert.equal(effectiveLabel(sample(1, "anxious", { override: "steady" })), "steady");
});

test("the emotion distribution uses the correction before the label", () => {
  const r = scored(0, "dsa", 70, { affect: [sample(1, "anxious"), sample(3, "anxious", { override: "steady" }), sample(5, "steady"), sample(7, "confident")] });
  const { distribution } = emotionSummary([r]);
  assert.deepEqual(distribution, { anxious: 1, steady: 2, confident: 1 });
});

test("the timeline is ordered by round and turn, whatever order it came in", () => {
  const a = scored(1, "hld", 60, { affect: [sample(8, "curious"), sample(2, "flat", { valence: -0.2, arousal: 0.1 })] });
  const b = scored(0, "dsa", 60, { affect: [sample(6, "steady"), sample(4, "uncertain", { override: "steady" })] });
  const { timeline } = emotionSummary([a, b]);
  assert.deepEqual(
    timeline.map((p) => [p.round, p.k, p.label]),
    [[0, 4, "steady"], [0, 6, "steady"], [1, 2, "flat"], [1, 8, "curious"]],
  );
  assert.equal(timeline[2].valence, -0.2);
  assert.equal(timeline[2].arousal, 0.1);
});

test("the report always has exactly three actions: the summary's, then the rounds', then fixed ones", () => {
  const rounds = [scored(0, "dsa", 70, { score: score(70, ["r1", "r2"]) })];
  assert.equal(buildLoopReport({ rounds, summary: summary(), model: "m", now: NOW }).actions.length, ACTIONS_COUNT);
  assert.deepEqual(buildLoopReport({ rounds, summary: summary({ actions: ["only one"] }), model: "m", now: NOW }).actions.slice(0, 3), ["only one", "r1", "r2"]);
  const none = buildLoopReport({ rounds: [scored(0, "dsa", 70, { score: score(70, []) })], summary: null, model: "m", now: NOW });
  assert.equal(none.actions.length, ACTIONS_COUNT);
  assert.ok(none.actions.every((a) => a.length > 10));
  assert.equal(buildLoopReport({ rounds, summary: summary({ actions: ["a", "b", "c", "d", "e"] }), model: "m", now: NOW }).actions.length, ACTIONS_COUNT);
});

test("without a written summary the report still stands, and says so", () => {
  const report = buildLoopReport({ rounds: [scored(0, "dsa", 64)], summary: null, model: "sonnet", now: NOW });
  assert.equal(report.overall, 64);
  assert.equal(report.verdict, verdictFor(64));
  assert.match(report.summary, /could not be written/i);
  assert.deepEqual(report.emotion.moments, []);
  assert.equal(report.generatedAt, NOW);
  assert.equal(report.model, "sonnet");
});

test("the verdict follows the overall score and the summary text is kept", () => {
  const report = buildLoopReport({ rounds: [scored(0, "dsa", 88)], summary: summary({ summary: "Clear and calm." }), model: "m", now: NOW });
  assert.equal(report.verdict, "strong-hire");
  assert.equal(report.summary, "Clear and calm.");
});

test("loop delivery pools the words of every round, so a long round counts for more", () => {
  const long = Array.from({ length: 10 }, (_, k) => turn(k * 2 + 1, "me", k * 5000, k * 5000 + 3000, "um ".repeat(2) + "word ".repeat(18)));
  const short = [turn(1, "me", 0, 3000, "um " + "word ".repeat(19))];
  const rounds = [scored(0, "dsa", 70, { turns: long }), scored(1, "hld", 70, { turns: short })];
  const report = buildLoopReport({ rounds, summary: summary(), model: "m", now: NOW });
  // 21 fillers in 220 words
  assert.equal(report.delivery.fillerPer100, 9.55);
});

test("the delivery notes say what to change in plain words", () => {
  const base = { wpmMedian: 140, fillerPer100: 1, hedgePer100: 2, longPauseCount: 0, medianResponseLatencyMs: 1200, talkRatio: 0.5, notes: [] };
  assert.match(deliveryNotes({ ...base, wpmMedian: 190 }).join(" "), /190 words a minute/);
  assert.match(deliveryNotes({ ...base, wpmMedian: 190 }).join(" "), /fast/i);
  assert.match(deliveryNotes({ ...base, wpmMedian: 90 }).join(" "), /slow/i);
  assert.match(deliveryNotes(base).join(" "), /comfortable|healthy/i);
  assert.match(deliveryNotes({ ...base, fillerPer100: 6 }).join(" "), /filler/i);
  assert.match(deliveryNotes({ ...base, longPauseCount: 3 }).join(" "), /3 long pauses/i);
  assert.ok(deliveryNotes({ ...base, wpmMedian: 0 }).every((n) => !/words a minute/.test(n)), "no pace note for a loop that was typed");
});
