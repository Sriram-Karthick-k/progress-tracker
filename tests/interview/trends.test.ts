import { test } from "node:test";
import assert from "node:assert/strict";
import { summarize } from "../../lib/interview/interview";
import { TREND_MAX, groupLoops, progressStats, trendChange, trendPoints, trendSeries } from "../../lib/interview/interviewTrends";
import { DEFAULT_SETTINGS, type Loop, type LoopReport, type LoopSummary } from "../../lib/interview/interviewTypes";
import { makeLoop, makeRound } from "./fixtures";

const report = (overall: number, over: Partial<LoopReport> = {}): LoopReport => ({
  overall,
  verdict: overall >= 70 ? "hire" : "lean-hire",
  weights: {},
  summary: "s",
  delivery: { wpmMedian: 130, fillerPer100: 2, hedgePer100: 1, longPauseCount: 0, medianResponseLatencyMs: 900, talkRatio: 0.5, notes: [] },
  emotion: { distribution: { confident: 3, steady: 1 }, timeline: [], moments: [], notes: [] },
  actions: [],
  generatedAt: "2026-12-10T10:00:00.000Z",
  model: "sonnet",
  ...over,
});
const done = (n: number, overall: number, day: number, over: Partial<Loop> = {}): Loop =>
  makeLoop([makeRound(0, "dsa", { status: "done", score: { overall, verdict: "hire" } as never })], {
    n,
    status: "done",
    createdAt: `2026-12-${String(day).padStart(2, "0")}T09:00:00.000Z`,
    finishedAt: `2026-12-${String(day).padStart(2, "0")}T10:00:00.000Z`,
    report: report(overall),
    ...over,
  });
const sum = (l: Loop) => summarize(l);

test("a summary carries the company of an interview planned from a job, and the share of confident moments", () => {
  const plain = sum(done(1, 70, 1));
  assert.equal(plain.company, null);
  assert.equal(plain.metrics.confidentShare, 0.75, "3 of 4 labelled moments");
  const job = sum(done(2, 70, 2, { preset: "auto", job: { company: "Northwind Freight", description: "d", summary: "s", level: "Senior", skills: [] } }));
  assert.equal(job.company, "Northwind Freight");
  assert.equal(sum(makeLoop([makeRound(0)])).metrics.confidentShare, null, "no report, no share");
});

test("the trend is the finished interviews with a report, oldest first, at most the last eight", () => {
  const loops = Array.from({ length: 11 }, (_, i) => sum(done(i + 1, 40 + i, i + 1)));
  const draft = sum(makeLoop([makeRound(0)], { n: 12, status: "ready", createdAt: "2026-12-20T09:00:00.000Z" }));
  const points = trendPoints([draft, ...loops].reverse());
  assert.equal(points.length, TREND_MAX);
  assert.deepEqual(points.map((p) => p.n), [4, 5, 6, 7, 8, 9, 10, 11]);
  assert.deepEqual(points.map((p) => p.score), [43, 44, 45, 46, 47, 48, 49, 50]);
});

test("one interview is one point, and no interview is no point", () => {
  assert.equal(trendPoints([sum(done(1, 66, 1))]).length, 1);
  assert.deepEqual(trendPoints([]), []);
});

test("each series keeps only the points that have the number, and a pace of zero is no number", () => {
  const a = sum(done(1, 60, 1));
  const b = sum(done(2, 70, 2, { report: report(70, { delivery: { wpmMedian: 0, fillerPer100: 0, hedgePer100: 0, longPauseCount: 0, medianResponseLatencyMs: 0, talkRatio: 0, notes: [] } }) }));
  const points = trendPoints([a, b]);
  assert.deepEqual(trendSeries(points, "score").map((p) => p.value), [60, 70]);
  assert.deepEqual(trendSeries(points, "pace").map((p) => p.n), [1], "an interview with no speech has no pace");
  assert.deepEqual(trendSeries(points, "confident").map((p) => p.value), [75, 75], "shown as a percentage");
});

test("the change is the last point against the one before, and absent for a single point", () => {
  const points = trendPoints([sum(done(1, 60, 1)), sum(done(2, 72, 2))]);
  assert.deepEqual(trendChange(trendSeries(points, "score")), { latest: 72, delta: 12 });
  assert.equal(trendChange(trendSeries(points.slice(0, 1), "score")), null);
  assert.equal(trendChange([]), null);
});

test("open interviews and history are kept apart, newest first, and nothing finished is lost", () => {
  const loops = [
    sum(done(1, 60, 1)),
    sum(makeLoop([makeRound(0)], { n: 2, status: "paused", createdAt: "2026-12-05T09:00:00.000Z" })),
    sum(done(3, 80, 9)),
    sum(makeLoop([makeRound(0)], { n: 4, status: "abandoned", createdAt: "2026-12-07T09:00:00.000Z", finishedAt: "2026-12-07T09:30:00.000Z" })),
    sum(makeLoop([makeRound(0)], { n: 5, status: "analyzing", createdAt: "2026-12-08T09:00:00.000Z" })),
    sum(makeLoop([makeRound(0)], { n: 6, status: "draft", createdAt: "2026-12-10T09:00:00.000Z" })),
  ];
  const g = groupLoops(loops);
  assert.deepEqual(g.open.map((l) => l.n), [6, 2], "newest first");
  assert.deepEqual(g.history.map((l) => l.n), [3, 5, 4, 1]);
});

test("a blind round keeps its title hidden in the list until the loop is done", () => {
  const blind = makeRound(0, "dsa", { status: "live", topic: { kind: "problem", ref: "two-sum", title: "Two Sum", hints: [] } });
  const s = summarize(makeLoop([blind], { status: "live" }));
  assert.notEqual(s.rounds[0].title, "Two Sum");
  void DEFAULT_SETTINGS;
});

test("the progress numbers: how many finished, the latest and its change, the best, and the average of the ones on the chart", () => {
  assert.deepEqual(progressStats([]), { finished: 0, latest: null, best: null, average: null });
  const one = progressStats([sum(done(1, 66, 1))]);
  assert.deepEqual([one.finished, one.latest, one.best, one.average], [1, { n: 1, score: 66, delta: null }, { n: 1, score: 66 }, 66]);
  const many = Array.from({ length: 10 }, (_, i) => sum(done(i + 1, [90, 40, 50, 60, 70, 80, 60, 70, 80, 90][i], i + 1)));
  const s = progressStats(many);
  assert.equal(s.finished, 10, "every finished interview counts, not only the eight on the chart");
  assert.deepEqual(s.latest, { n: 10, score: 90, delta: 10 });
  assert.deepEqual(s.best, { n: 1, score: 90 }, "the best of all, even one that has left the chart");
  assert.equal(s.average, 70, "the mean of the last eight: 50 60 70 80 60 70 80 90");
  const withOpen = progressStats([sum(done(1, 70, 1)), sum(makeLoop([makeRound(0)], { n: 2, status: "paused", createdAt: "2026-12-05T09:00:00.000Z" }))]);
  assert.equal(withOpen.finished, 1, "an open interview is not a finished one");
});
