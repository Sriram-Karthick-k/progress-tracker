import { test } from "node:test";
import assert from "node:assert/strict";
import { PRESET_ROUNDS, parseBuild, totalMinutes, type BuildRequest } from "../../lib/interview/interviewBuild";
import { DEFAULT_TIME_BOX, ROUNDS_MAX, ROUNDS_MIN, TIME_BOX_MAX, TIME_BOX_MIN } from "../../lib/interview/interviewTypes";

const ok = (body: unknown): BuildRequest => {
  const r = parseBuild(body);
  assert.ok(r.ok, r.ok ? "" : r.error);
  return (r as { ok: true; value: BuildRequest }).value;
};
const bad = (body: unknown): string => {
  const r = parseBuild(body);
  assert.equal(r.ok, false, JSON.stringify(body));
  return r.ok ? "" : r.error;
};
const round = (type: string, over: Record<string, unknown> = {}) => ({ type, ...over });

test("the presets expand to the right rounds in the right order with the default time boxes", () => {
  assert.deepEqual(PRESET_ROUNDS.full.map((r) => [r.type, r.timeBoxMin]), [["dsa", 45], ["lld", 45], ["hld", 45], ["final", 30]]);
  assert.deepEqual(PRESET_ROUNDS.dsa.map((r) => r.type), ["dsa"]);
  assert.deepEqual(PRESET_ROUNDS.design.map((r) => [r.type, r.timeBoxMin]), [["lld", 45], ["hld", 45]]);
  assert.equal(PRESET_ROUNDS.custom.length, 0, "a custom loop starts empty: the builder fills it");
  assert.deepEqual(DEFAULT_TIME_BOX, { dsa: 45, lld: 45, hld: 45, final: 30 });
});

test("a preset on its own fills in its rounds, every topic automatic", () => {
  const full = ok({ preset: "full" });
  assert.equal(full.preset, "full");
  assert.deepEqual(full.rounds.map((r) => r.type), ["dsa", "lld", "hld", "final"]);
  assert.ok(full.rounds.every((r) => r.topic.kind === "auto"));
  assert.deepEqual(ok({ preset: "design" }).rounds.map((r) => r.type), ["lld", "hld"]);
  assert.deepEqual(ok({}).rounds.map((r) => r.type), ["dsa"], "no preset means the DSA round, as before");
  assert.deepEqual(ok({ preset: "dsa", rounds: [] }).rounds.map((r) => r.type), ["dsa"], "an empty list on a preset means the defaults");
});

test("a custom loop needs its rounds, between 1 and 8, in the order given", () => {
  assert.match(bad({ preset: "custom" }), /round/i);
  assert.match(bad({ preset: "custom", rounds: [] }), /round/i);
  const two = ok({ preset: "custom", rounds: [round("hld", { timeBoxMin: 5 }), round("dsa", { timeBoxMin: 5 })] });
  assert.deepEqual(two.rounds.map((r) => [r.type, r.timeBoxMin]), [["hld", 5], ["dsa", 5]]);
  assert.equal(ok({ preset: "custom", rounds: Array.from({ length: ROUNDS_MAX }, () => round("dsa")) }).rounds.length, ROUNDS_MAX);
  assert.match(bad({ preset: "custom", rounds: Array.from({ length: ROUNDS_MAX + 1 }, () => round("dsa")) }), new RegExp(String(ROUNDS_MAX)));
  assert.equal(ROUNDS_MIN, 1);
});

test("a preset may be edited by sending its rounds: they win over the defaults, within the same limits", () => {
  const edited = ok({ preset: "full", rounds: [round("lld"), round("dsa", { timeBoxMin: 30 })] });
  assert.equal(edited.preset, "full");
  assert.deepEqual(edited.rounds.map((r) => [r.type, r.timeBoxMin]), [["lld", 45], ["dsa", 30]]);
});

test("a time box is a whole number of minutes from 5 to 90, and defaults to the type's own", () => {
  assert.equal(ok({ preset: "custom", rounds: [round("final")] }).rounds[0].timeBoxMin, 30);
  assert.equal(ok({ preset: "custom", rounds: [round("dsa", { timeBoxMin: TIME_BOX_MIN })] }).rounds[0].timeBoxMin, 5);
  assert.equal(ok({ preset: "custom", rounds: [round("dsa", { timeBoxMin: TIME_BOX_MAX })] }).rounds[0].timeBoxMin, 90);
  for (const t of [4, 91, 0, -5, 12.5, "45", null, Infinity]) assert.match(bad({ preset: "custom", rounds: [round("dsa", { timeBoxMin: t })] }), /minutes/i, String(t));
});

test("an unknown preset, round type, topic kind or ceiling is refused", () => {
  assert.match(bad({ preset: "marathon" }), /preset/i);
  assert.match(bad({ preset: "custom", rounds: [round("behavioral")] }), /type/i);
  assert.match(bad({ preset: "custom", rounds: [round("dsa", { topic: { kind: "random" } })] }), /topic/i);
  assert.match(bad({ preset: "custom", rounds: [round("dsa", { ceiling: "impossible" })] }), /easy, medium or hard/i);
  assert.match(bad({ preset: "custom", rounds: ["dsa"] }), /round/i);
  assert.match(bad("nope"), /object/i);
});

test("a chosen topic carries what it needs: a ref for a problem or resource, a title for a free one", () => {
  const rounds = ok({
    preset: "custom",
    rounds: [
      round("dsa", { topic: { kind: "problem", ref: "p-lc1" }, ceiling: "medium" }),
      round("hld", { topic: { kind: "resource", ref: "r-hld-caching" } }),
      round("final", { topic: { kind: "free", title: "My payments project" } }),
      round("lld", { topic: { kind: "auto" } }),
    ],
  }).rounds;
  assert.deepEqual(rounds[0].topic, { kind: "problem", ref: "p-lc1" });
  assert.equal(rounds[0].ceiling, "medium");
  assert.deepEqual(rounds[1].topic, { kind: "resource", ref: "r-hld-caching" });
  assert.deepEqual(rounds[2].topic, { kind: "free", title: "My payments project" });
  assert.deepEqual(rounds[3].topic, { kind: "auto" });
  assert.match(bad({ preset: "custom", rounds: [round("dsa", { topic: { kind: "problem" } })] }), /ref/i);
  assert.match(bad({ preset: "custom", rounds: [round("hld", { topic: { kind: "resource", ref: "" } })] }), /ref/i);
  assert.match(bad({ preset: "custom", rounds: [round("final", { topic: { kind: "free", title: "  " } })] }), /title/i);
  assert.match(bad({ preset: "custom", rounds: [round("final", { topic: { kind: "free", title: "x".repeat(121) } })] }), /title/i);
});

test("loop settings may change the persona and the ceiling; nothing else gets through", () => {
  const r = ok({ preset: "dsa", settings: { persona: "tough", ceiling: "easy", voiceId: "evil", speechRate: 99 } });
  assert.deepEqual(r.settings, { persona: "tough", ceiling: "easy" });
  assert.deepEqual(ok({ preset: "dsa" }).settings, {});
  assert.match(bad({ preset: "dsa", settings: { persona: "angry" } }), /persona/i);
  assert.match(bad({ preset: "dsa", settings: { ceiling: "extreme" } }), /ceiling/i);
});

test("the total time is the sum of the time boxes", () => {
  assert.equal(totalMinutes(PRESET_ROUNDS.full), 165);
  assert.equal(totalMinutes([]), 0);
});

// ---------- an interview made from a job description (the "auto" preset) ----------

const JD = "We are hiring a senior backend engineer to build payment services in Java and Spring Boot on AWS, using Kafka and PostgreSQL.";
const job = (over: Record<string, unknown> = {}) => ({ description: JD, company: "Acme Pay", summary: "Payments backend.", level: "senior backend engineer", skills: ["Java", "Kafka"], ...over });

test("an auto interview carries its rounds and the job it was planned from", () => {
  const r = ok({ preset: "auto", rounds: [round("dsa", { ceiling: "medium" }), round("final")], job: job() });
  assert.equal(r.preset, "auto");
  assert.equal(r.rounds.length, 2);
  assert.deepEqual(r.job, { description: JD, company: "Acme Pay", summary: "Payments backend.", level: "senior backend engineer", skills: ["Java", "Kafka"] });
});

test("an auto interview needs its job and its rounds, and the job must be readable", () => {
  assert.match(bad({ preset: "auto", rounds: [round("dsa")] }), /job description/i);
  assert.match(bad({ preset: "auto", job: job() }), /rounds|plan/i);
  assert.match(bad({ preset: "auto", rounds: [round("dsa")], job: job({ description: "short" }) }), /too short/i);
  assert.match(bad({ preset: "auto", rounds: [round("dsa")], job: "text" }), /job description/i);
});

test("the company is optional, and the extras of the job are cleaned", () => {
  const r = ok({ preset: "auto", rounds: [round("dsa")], job: { description: JD, skills: ["Java", 4, "  Kafka  ", "java", ...Array.from({ length: 20 }, (_, i) => `s${i}`)], summary: "x".repeat(900) } });
  assert.equal(r.job?.company, null);
  assert.equal(r.job?.skills.length, 12);
  assert.deepEqual(r.job?.skills.slice(0, 2), ["Java", "Kafka"]);
  assert.ok((r.job?.summary.length ?? 0) <= 400);
  assert.equal(r.job?.level, "");
});

test("a job sent with another preset is ignored, and every other preset has no job", () => {
  assert.equal(ok({ preset: "full", job: job() }).job, null);
  assert.equal(ok({ preset: "dsa" }).job, null);
  assert.equal(PRESET_ROUNDS.auto.length, 0, "an auto interview starts empty: the plan fills it");
});
