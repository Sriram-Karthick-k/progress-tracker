import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { analysisStatus, analyzeLoop, analyzeRound, askValidated, extractJson, finishReport, startAnalysis, type AnalyzeDeps } from "../../lib/interview/interviewAnalyze";
import { createStore, type Store } from "../../lib/interview/interview";
import { NO_SUMMARY } from "../../lib/interview/interviewReport";
import type { Loop } from "../../lib/interview/interviewTypes";
import { NOW, makeLoop, makeRound, turn } from "./fixtures";

let dir = "";
let store: Store;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "interview-analyze-"));
  store = createStore(dir);
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

const TURNS = [
  turn(0, "interviewer", 0, 4000, "Tell me how you would do it."),
  turn(1, "me", 5000, 9000, "Um, I think a hash map keyed by value works here."),
  turn(2, "interviewer", 9500, 12000, "And the cost?"),
  turn(3, "me", 13000, 17000, "Linear time and linear space, definitely."),
];

const affectJson = (over: Record<string, unknown> = {}) =>
  JSON.stringify({
    kind: "affect",
    samples: [
      { k: 1, label: "uncertain", valence: -0.2, arousal: 0.4, certainty: 0.6, evidence: ["I think a hash map"], context: "first question" },
      { k: 3, label: "confident", valence: 0.4, arousal: 0.5, certainty: 0.7, evidence: ["Linear time and linear space"], context: "asked about cost" },
    ],
    ...over,
  });

const rubricJson = (over: Record<string, unknown> = {}) =>
  JSON.stringify({
    kind: "rubric",
    dimensions: [
      { key: "complexity", score: 4, evidence: [{ k: 3, quote: "Linear time and linear space" }], comment: "Stated both costs." },
      { key: "approach", score: 3, evidence: [{ k: 1, quote: "a hash map keyed by value" }], comment: "A plan, with a hedge." },
      { key: "clarifying", score: 2, evidence: [], comment: "No questions asked." },
      { key: "correctness", score: 3, evidence: [], comment: "No code to run." },
    ],
    overall: 61,
    verdict: "lean-hire",
    strengths: ["States complexity"],
    improvements: ["Ask clarifying questions"],
    actions: ["Ask two questions before starting"],
    ...over,
  });

const summaryJson = (over: Record<string, unknown> = {}) =>
  JSON.stringify({
    kind: "loop-summary",
    summary: "A steady round.",
    actions: ["Ask questions first", "Dry-run one example", "Name the trade-off"],
    emotionNotes: ["Unsure at the start, firmer once the cost came up."],
    moments: [{ round: 0, k: 1, label: "uncertain", quote: "I think a hash map", context: "first question", tip: "Say it as a decision." }],
    ...over,
  });

type Ask = { prompts: string[]; ask: AnalyzeDeps["ask"] };
/** A fake Claude: answers by what the prompt asks for. `answers` can hold several answers per kind, used in order. */
function fakeClaude(answers: { affect?: string[]; rubric?: string[]; summary?: string[] }): Ask {
  const used = { affect: 0, rubric: 0, summary: 0 };
  const prompts: string[] = [];
  return {
    prompts,
    ask: async (prompt) => {
      prompts.push(prompt);
      const kind = prompt.includes("Give exactly one sample") ? "affect" : prompt.includes("Rubric (use exactly") ? "rubric" : "summary";
      const list = answers[kind] ?? [];
      const answer = list[Math.min(used[kind]++, list.length - 1)];
      if (answer === undefined) throw new Error("Claude was not asked for " + kind);
      return answer;
    },
  };
}

function deps(claude: Ask, written: Loop[] = []): AnalyzeDeps {
  return { ask: claude.ask, store, now: () => NOW, writeNote: (l) => (written.push(l), "note.md"), model: "sonnet" };
}

const breakLoop = (rounds = [makeRound(0, "dsa", { status: "break", turns: TURNS, topic: { kind: "free", ref: null, title: "Two Sum", hints: [] }, elapsedSec: 600 })], over: Partial<Loop> = {}) =>
  store.createLoop(makeLoop(rounds, { status: "analyzing", ...over }));

test("a round gets its delivery numbers, emotions and score, and moves on to done", async () => {
  const loop = breakLoop();
  const claude = fakeClaude({ affect: [affectJson()], rubric: [rubricJson()] });
  const steps: string[] = [];
  const failures = await analyzeRound(deps(claude), loop.n, 0, (s) => steps.push(s));
  assert.deepEqual(failures, []);
  assert.deepEqual(steps, ["delivery", "affect", "rubric"]);
  const r = store.readLoop(loop.n)!.rounds[0];
  assert.equal(r.status, "done");
  assert.equal(r.analysis, "done");
  assert.ok(r.metrics && r.metrics.fillerPer100 > 0, "delivery numbers come from code");
  assert.deepEqual(r.affect.map((a) => [a.k, a.label, a.override]), [[1, "uncertain", null], [3, "confident", null]]);
  assert.equal(r.score?.overall, 61);
  assert.deepEqual(r.score?.dimensions.map((d) => d.key), ["clarifying", "approach", "complexity", "correctness"]); // rubric order
  assert.equal(r.score?.dimensions[0].label, "Clarifying questions");
});

test("a quote that is not in the turn is sent back once, with the reason, and the second answer is used", async () => {
  const loop = breakLoop();
  const bad = affectJson({ samples: [{ k: 1, label: "uncertain", valence: 0, arousal: 0.4, certainty: 0.5, evidence: ["I am scared"], context: "" }, { k: 3, label: "confident", valence: 0.4, arousal: 0.5, certainty: 0.7, evidence: ["Linear time"], context: "" }] });
  const claude = fakeClaude({ affect: [bad, affectJson()], rubric: [rubricJson()] });
  await analyzeRound(deps(claude), loop.n, 0);
  const affectPrompts = claude.prompts.filter((p) => p.includes("Give exactly one sample"));
  assert.equal(affectPrompts.length, 2);
  assert.match(affectPrompts[1], /rejected for these reasons/);
  assert.match(affectPrompts[1], /I am scared/);
  assert.equal(store.readLoop(loop.n)!.rounds[0].analysis, "done");
});

test("when the retry is rejected too, that part fails but the delivery numbers and the other part stay", async () => {
  const loop = breakLoop();
  const bad = affectJson({ samples: [] });
  const claude = fakeClaude({ affect: [bad], rubric: [rubricJson()] });
  const failures = await analyzeRound(deps(claude), loop.n, 0);
  assert.equal(failures.length, 1);
  assert.match(failures[0], /^Emotions/);
  const r = store.readLoop(loop.n)!.rounds[0];
  assert.equal(r.analysis, "failed");
  assert.match(r.analysisError ?? "", /Emotions/);
  assert.ok(r.metrics, "delivery numbers kept");
  assert.equal(r.score?.overall, 61, "the score that did come back is kept");
  assert.equal(r.status, "done", "a failed analysis does not leave the round stuck");
});

test("when Claude cannot be run at all, both parts fail and the round is still done with its numbers", async () => {
  const loop = breakLoop();
  const failing: AnalyzeDeps = { ...deps(fakeClaude({})), ask: async () => Promise.reject(new Error("Claude is not installed")) };
  const failures = await analyzeRound(failing, loop.n, 0);
  assert.equal(failures.length, 2);
  const r = store.readLoop(loop.n)!.rounds[0];
  assert.deepEqual([r.analysis, r.status, r.score, r.metrics !== null], ["failed", "done", null, true]);
  assert.match(failures.join(" "), /not installed/);
});

test("a re-analysis keeps my emotion corrections and does not wipe a good score when a part fails", async () => {
  const loop = breakLoop();
  await analyzeRound(deps(fakeClaude({ affect: [affectJson()], rubric: [rubricJson()] })), loop.n, 0);
  const l = store.readLoop(loop.n)!;
  l.rounds[0].affect[0].override = "steady";
  store.writeLoop(l);

  await analyzeRound(deps(fakeClaude({ affect: [affectJson()], rubric: [JSON.stringify({ kind: "rubric" })] })), loop.n, 0);
  const r = store.readLoop(loop.n)!.rounds[0];
  assert.equal(r.affect[0].override, "steady");
  assert.equal(r.score?.overall, 61, "the earlier score stays when the new one was rejected");
  assert.equal(r.analysis, "failed");
});

test("a round where I said nothing is marked failed with a plain reason and asks Claude nothing", async () => {
  const loop = breakLoop([makeRound(0, "dsa", { status: "break", turns: [turn(0, "interviewer", 0, 3000, "Hello")] })]);
  const claude = fakeClaude({});
  const failures = await analyzeRound(deps(claude), loop.n, 0);
  assert.deepEqual(claude.prompts, []);
  assert.match(failures[0], /Nothing was said/);
  assert.equal(store.readLoop(loop.n)!.rounds[0].status, "done");
});

test("when the last round is analysed the loop gets its report, becomes done and the note is written", async () => {
  const loop = breakLoop();
  const written: Loop[] = [];
  const claude = fakeClaude({ affect: [affectJson()], rubric: [rubricJson()], summary: [summaryJson()] });
  const steps: string[] = [];
  const failures = await analyzeLoop(deps(claude, written), loop.n, 0, (s) => steps.push(s));
  assert.deepEqual(failures, []);
  assert.deepEqual(steps, ["delivery", "affect", "rubric", "report"]);
  const done = store.readLoop(loop.n)!;
  assert.equal(done.status, "done");
  assert.equal(done.finishedAt, NOW);
  assert.equal(done.report?.summary, "A steady round.");
  assert.equal(done.report?.overall, 61);
  assert.equal(done.report?.actions.length, 3);
  assert.equal(done.report?.emotion.moments.length, 1);
  assert.deepEqual(done.report?.emotion.notes, ["Unsure at the start, firmer once the cost came up."]);
  assert.equal(written.length, 1);
  assert.equal(written[0].status, "done");
});

test("a summary that cannot be validated still gives a finished loop, with the plain fallback text", async () => {
  const loop = breakLoop();
  const claude = fakeClaude({ affect: [affectJson()], rubric: [rubricJson()], summary: [summaryJson({ actions: ["only one"] })] }); // the loop summary needs exactly three
  await analyzeLoop(deps(claude), loop.n, 0);
  const done = store.readLoop(loop.n)!;
  assert.equal(done.status, "done");
  assert.equal(done.report?.summary, NO_SUMMARY);
  assert.equal(done.report?.overall, 61);
});

test("the report waits while another round is still to be played or analysed", async () => {
  const loop = breakLoop([makeRound(0, "dsa", { status: "break", turns: TURNS, topic: { kind: "free", ref: null, title: "x", hints: [] } }), makeRound(1, "hld", { status: "pending" })], { status: "live" });
  const claude = fakeClaude({ affect: [affectJson()], rubric: [rubricJson()], summary: [summaryJson()] });
  await analyzeLoop(deps(claude), loop.n, 0);
  const after = store.readLoop(loop.n)!;
  assert.equal(after.status, "live");
  assert.equal(after.report, null);
  assert.equal(after.rounds[0].status, "done");
  assert.equal(await finishReport(deps(claude), loop.n), false);
});

test("re-analysing a finished loop replaces its report and keeps it done", async () => {
  const loop = breakLoop();
  const claude = fakeClaude({ affect: [affectJson()], rubric: [rubricJson()], summary: [summaryJson()] });
  await analyzeLoop(deps(claude), loop.n, 0);
  const second = fakeClaude({ affect: [affectJson()], rubric: [rubricJson({ overall: 80, verdict: "hire" })], summary: [summaryJson({ summary: "Better this time." })] });
  await analyzeLoop(deps(second), loop.n, null);
  const done = store.readLoop(loop.n)!;
  assert.equal(done.status, "done");
  assert.equal(done.report?.summary, "Better this time.");
  assert.equal(done.report?.overall, 80);
});

test("a job in the background reports its steps and how it ended, and a second one waits for the first", async () => {
  const loop = breakLoop();
  const claude = fakeClaude({ affect: [affectJson()], rubric: [rubricJson()], summary: [summaryJson()] });
  assert.equal(analysisStatus(loop.n).status, "idle");
  const first = startAnalysis(loop.n, 0, deps(claude));
  assert.equal(first.status, "running");
  startAnalysis(loop.n, undefined, deps(claude)); // queued behind the first
  for (let i = 0; i < 200 && analysisStatus(loop.n).status === "running"; i++) await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual(analysisStatus(loop.n), { status: "done", step: null, error: null });
  assert.equal(store.readLoop(loop.n)!.status, "done");
});

test("the answer may come in a markdown fence or with a sentence around it", () => {
  assert.deepEqual(extractJson('```json\n{"a":1}\n```'), { a: 1 });
  assert.deepEqual(extractJson('Here you go: {"a":{"b":2}} Hope that helps.'), { a: { b: 2 } });
  assert.throws(() => extractJson("no json at all"));
});

test("askValidated gives up after two answers and says why", async () => {
  let calls = 0;
  const d = deps(fakeClaude({}));
  d.ask = async () => (calls++, "not json");
  const res = await askValidated(d, () => "p", () => ({ ok: true, value: 1 }));
  assert.equal(calls, 2);
  assert.deepEqual(res, { ok: false, errors: ["The answer was not a single JSON object."] });
});

test("after an interruption only the rounds still waiting are analysed, then the report", async () => {
  const analysed = makeRound(0, "dsa", { status: "done", analysis: "done", turns: TURNS, score: { overall: 70, verdict: "hire", dimensions: [], strengths: [], improvements: [], actions: [], comment: "" } as never });
  const waiting = makeRound(1, "dsa", { status: "break", turns: TURNS, topic: { kind: "free", ref: null, title: "Two Sum", hints: [] }, elapsedSec: 600 });
  const loop = store.createLoop(makeLoop([analysed, waiting], { status: "analyzing" }));
  const claude = fakeClaude({ affect: [affectJson()], rubric: [rubricJson()], summary: [summaryJson()] });
  await analyzeLoop(deps(claude), loop.n, "waiting");
  assert.equal(claude.prompts.filter((p) => p.includes("Give exactly one sample")).length, 1, "only the waiting round");
  const done = store.readLoop(loop.n)!;
  assert.equal(done.status, "done");
  assert.equal(done.rounds[1].status, "done");
  assert.equal(done.rounds[0].score?.overall, 70);
});
