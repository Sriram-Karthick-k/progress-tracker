import { test } from "node:test";
import assert from "node:assert/strict";
import { PRESSURE_AREAS, pressureArea, pressureWindow, seedOf } from "../../lib/interview/interviewPressure";
import { affectPrompt, pressureGuide, rubricPrompt, loopSummaryPrompt, systemPrompt, type PromptRound } from "../../lib/interview/interviewPrompts";
import { DEFAULT_SETTINGS, PERSONAS, RUBRICS, type RoundType } from "../../lib/interview/interviewTypes";
import { validateRubric } from "../../lib/interview/interviewValidate";
import { makeRound, turn } from "./fixtures";

const roundOf = (type: RoundType, over: Partial<PromptRound> = {}): PromptRound => ({ type, topic: { kind: "free", ref: null, title: `Topic of ${type}`, hints: [] }, brief: `notes for ${type}`, timeBoxMin: 45, ...over });

test("every technical round carries the surprise question, the closing talk does not", () => {
  for (const type of ["dsa", "lld", "hld"] as const) {
    const p = systemPrompt(roundOf(type), DEFAULT_SETTINGS);
    assert.match(p, /^The surprise question$/m, type);
    assert.match(p, /change the subject without warning/i);
  }
  assert.doesNotMatch(systemPrompt(roundOf("final"), DEFAULT_SETTINGS), /surprise question/i);
});

test("it is asked once, in a window worked out from the time box, and never as a test", () => {
  assert.deepEqual(pressureWindow(45), { from: 15, to: 30 });
  assert.deepEqual(pressureWindow(20), { from: 7, to: 13 });
  const w = pressureWindow(4);
  assert.ok(w.from >= 2 && w.to > w.from, "a very short round still gets a window");
  const p = pressureGuide(roundOf("dsa", { timeBoxMin: 30 }), "neutral");
  assert.match(p, /between about 10 and 20 minutes in/);
  assert.match(p, /Once only/);
  assert.match(p, /skip it rather than ask it late/);
  assert.match(p, /Never say that it is a test/);
  assert.match(p, /never sarcasm, mockery/);
  assert.match(p, /do not say whether they were right/i);
  assert.match(p, /back to where we were/i);
});

test("it asks for a fresh concrete question, not a definition, and says nothing of the answer it expects", () => {
  const p = pressureGuide(roundOf("hld"), "neutral");
  assert.match(p, /fresh, concrete mini-situation/);
  assert.match(p, /Never a textbook definition/);
  assert.match(p, /never the same question twice/);
  assert.ok(!/SELECT |CREATE INDEX/i.test(p), "no ready-made question is in the prompt to be repeated");
});

test("MySQL and SQL are most of the areas, and the area is stable for a round but differs between rounds", () => {
  const sql = PRESSURE_AREAS.filter((a) => /MySQL|SQL/.test(a));
  assert.ok(sql.length * 2 > PRESSURE_AREAS.length, "more than half are about MySQL or SQL");
  assert.ok(PRESSURE_AREAS.some((a) => !/MySQL|SQL/.test(a)), "and some are about something else");
  assert.equal(pressureArea("same round"), pressureArea("same round"));
  const seen = new Set(Array.from({ length: 80 }, (_, i) => pressureArea(`Problem ${i}\nnotes ${i}`)));
  assert.ok(seen.size >= 8, `80 different rounds reach ${seen.size} different areas`);
  assert.equal(seedOf("a"), seedOf("a"));
  assert.notEqual(seedOf("a"), seedOf("b"));
  // the same round rebuilt (the interviewer restarted) is told the same area
  const r = roundOf("dsa");
  assert.equal(systemPrompt(r, DEFAULT_SETTINGS), systemPrompt({ ...r }, DEFAULT_SETTINGS));
});

test("the persona changes the temperature of it, not the rule", () => {
  const texts = PERSONAS.map((p) => pressureGuide(roundOf("dsa"), p));
  assert.equal(new Set(texts).size, PERSONAS.length);
  for (const t of texts) {
    assert.match(t, /Once only/);
    assert.match(t, /One question/);
  }
  assert.match(pressureGuide(roundOf("dsa"), "friendly"), /Quick side question/);
  assert.match(pressureGuide(roundOf("dsa"), "tough"), /Stop there, quick one/);
});

test("a job's skills may take the place of the area, and only when there is a job", () => {
  const job = { company: "", description: "x".repeat(100), summary: "A backend job.", level: "", skills: ["MySQL", "Kafka"] };
  assert.match(pressureGuide(roundOf("dsa"), "neutral", job), /If one of the job's skills fits better/);
  assert.doesNotMatch(pressureGuide(roundOf("dsa"), "neutral", null), /job's skills/);
});

test("the rubric of a technical round can hold a pressure score, the closing round's cannot", () => {
  for (const type of ["dsa", "lld", "hld"] as const) {
    assert.ok(RUBRICS[type].some((d) => d.key === "pressure"), type);
    assert.ok(RUBRICS[type].length <= 8, "the validator takes at most 8 dimensions");
  }
  assert.ok(!RUBRICS.final.some((d) => d.key === "pressure"));
});

test("the scorer is told how to judge it, and to leave it out when there was none", () => {
  const r = makeRound(0, "dsa", { turns: [turn(0, "interviewer", 0, 1000, "Let me switch gears. A query got slow, what do you check?"), turn(1, "me", 1500, 4000, "I would run explain first")] });
  const p = rubricPrompt({ round: r, metrics: null });
  assert.match(p, /"pressure" dimension/);
  assert.match(p, /composure and method weigh more than a perfect answer/i);
  assert.match(p, /If there was no such question, leave "pressure" out/);
  assert.match(p, /do not let the surprise question lower them/);
  assert.match(p, /- pressure: Composure under a surprise question/);
  const fin = rubricPrompt({ round: makeRound(0, "final"), metrics: null });
  assert.doesNotMatch(fin, /pressure/i);
});

test("the emotion and the loop summary prompts know about the change of subject", () => {
  const r = makeRound(0, "dsa", { turns: [turn(0, "me", 0, 1000, "hello")] });
  assert.match(affectPrompt({ round: r, turns: r.turns, candidates: r.turns }), /sudden change of subject/);
  assert.match(loopSummaryPrompt({ rounds: [r], delivery: { wpmMedian: 130, fillerPer100: 1, hedgePer100: 1, longPauseCount: 0 }, overall: 60 }), /surprise question/);
});

test("an answer that scores the pressure dimension is accepted, with the seven others", () => {
  const turns = [turn(0, "interviewer", 0, 1000, "Let me switch gears."), turn(1, "me", 1500, 4000, "I would run explain first")];
  const dims = RUBRICS.dsa.map((d) => ({ key: d.key, score: 3, evidence: [], comment: "ok" }));
  assert.equal(dims.length, 8);
  const ok = validateRubric({ kind: "rubric", dimensions: dims, overall: 60, verdict: "lean-hire", strengths: ["a"], improvements: ["b"], actions: ["c"] }, "dsa", turns);
  assert.equal(ok.ok, true);
  const only4 = validateRubric({ kind: "rubric", dimensions: dims.slice(0, 4), overall: 60, verdict: "lean-hire", strengths: ["a"], improvements: ["b"], actions: ["c"] }, "dsa", turns);
  assert.equal(only4.ok, true, "a round with no surprise question still scores without it");
});
