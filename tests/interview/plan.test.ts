import { test } from "node:test";
import assert from "node:assert/strict";
import { JOB_MAX, JOB_MIN, generatePlan, parseJobInput, planPrompt, validatePlan } from "../../lib/interview/interviewPlan";
import { EMPTY_PROFILE } from "../../lib/interview/interviewTypes";

const JD = "We are hiring a senior backend engineer to build payment services in Java and Spring Boot on AWS, using Kafka and PostgreSQL. You will own services end to end and mentor others.";

const good = {
  summary: "Senior backend role building payment services.",
  level: "senior backend engineer",
  skills: ["Java", "Spring Boot", "Kafka", "PostgreSQL"],
  rounds: [
    { type: "dsa", timeBoxMin: 45, ceiling: "medium", why: "Coding is expected for every engineer." },
    { type: "hld", timeBoxMin: 60, why: "You will own services end to end." },
    { type: "final", timeBoxMin: 30, why: "Mentoring is part of the job." },
  ],
};

test("the job description is checked: long enough to read, not absurdly long, the company optional", () => {
  assert.equal(parseJobInput({ description: "too short" }).ok, false);
  assert.equal(parseJobInput({ description: "x".repeat(JOB_MAX + 1) }).ok, false);
  assert.equal(parseJobInput({ description: 5 }).ok, false);
  assert.equal(parseJobInput(null).ok, false);
  const a = parseJobInput({ description: JD, company: "  Acme Pay  " });
  assert.deepEqual(a.ok && a.value, { description: JD, company: "Acme Pay" });
  const b = parseJobInput({ description: JD, company: "   " });
  assert.equal(b.ok && b.value.company, null);
  assert.equal(parseJobInput({ description: JD, company: "x".repeat(200) }).ok, false);
  assert.ok(JOB_MIN >= 40);
});

test("control characters in the pasted text are cleaned, line breaks kept", () => {
  const r = parseJobInput({ description: `${JD}\u0000\u0007\nSecond line\r\nThird` });
  assert.ok(r.ok);
  assert.ok(!/[\u0000\u0007\r]/.test(r.value.description));
  assert.ok(r.value.description.includes("\nSecond line\nThird"));
});

test("the prompt carries the job, names the company or says it is not given, and lists what was rejected", () => {
  const p = planPrompt({ description: JD, company: "Acme Pay", profile: EMPTY_PROFILE });
  assert.ok(p.includes(JD));
  assert.ok(p.includes("Acme Pay"));
  const none = planPrompt({ description: JD, company: null, profile: EMPTY_PROFILE });
  assert.ok(/not given/i.test(none));
  const again = planPrompt({ description: JD, company: null, profile: EMPTY_PROFILE, rejected: ["rounds must have 1 to 8 items"] });
  assert.ok(again.includes("rounds must have 1 to 8 items"));
  const withProfile = planPrompt({ description: JD, company: null, profile: { ...EMPTY_PROFILE, level: "mid-level", role: "backend developer" } });
  assert.ok(withProfile.includes("mid-level"));
});

test("a good plan passes and keeps its order", () => {
  const v = validatePlan(good);
  assert.ok(v.ok);
  assert.deepEqual(v.value.rounds.map((r) => r.type), ["dsa", "hld", "final"]);
  assert.equal(v.value.rounds[0].ceiling, "medium");
  assert.equal(v.value.rounds[1].ceiling, undefined);
  assert.deepEqual(v.value.skills, ["Java", "Spring Boot", "Kafka", "PostgreSQL"]);
});

test("the final interview always comes last, and the other rounds keep their order", () => {
  const v = validatePlan({ ...good, rounds: [good.rounds[2], good.rounds[0], good.rounds[1]] });
  assert.ok(v.ok);
  assert.deepEqual(v.value.rounds.map((r) => r.type), ["dsa", "hld", "final"]);
});

test("time boxes are rounded into 5 to 90 minutes; a ceiling on a design round is dropped", () => {
  const v = validatePlan({ ...good, rounds: [{ type: "lld", timeBoxMin: 200, ceiling: "hard", why: "x" }, { type: "dsa", timeBoxMin: 2.4, why: "y" }] });
  assert.ok(v.ok);
  assert.deepEqual(v.value.rounds.map((r) => r.timeBoxMin), [90, 5]);
  assert.equal(v.value.rounds[0].ceiling, undefined);
});

test("what does not make sense is refused with a reason for each problem", () => {
  const bad = validatePlan({ summary: "", level: 3, skills: "Java", rounds: [] });
  assert.equal(bad.ok, false);
  assert.ok(!bad.ok && bad.errors.length >= 3);
  const many = validatePlan({ ...good, rounds: Array.from({ length: 9 }, () => good.rounds[0]) });
  assert.equal(many.ok, false);
  const type = validatePlan({ ...good, rounds: [{ type: "behavioural", timeBoxMin: 30, why: "x" }] });
  assert.equal(type.ok, false);
  assert.equal(validatePlan("not an object").ok, false);
});

test("skills are trimmed, de-duplicated and capped; over-long text is clipped, not refused", () => {
  const v = validatePlan({ ...good, skills: [" Java ", "java", ...Array.from({ length: 20 }, (_, i) => `skill ${i}`)], summary: "s".repeat(900), rounds: [{ ...good.rounds[0], why: "w".repeat(400) }] });
  assert.ok(v.ok);
  assert.equal(v.value.skills.length, 12);
  assert.equal(v.value.skills[0], "Java");
  assert.ok(v.value.summary.length <= 400);
  assert.ok(v.value.rounds[0].why.length <= 160);
});

test("a wrong first answer is asked for again with the reasons; two wrong answers give an error to show", async () => {
  const prompts: string[] = [];
  const answers = ["not json at all", JSON.stringify(good)];
  const ok = await generatePlan({ description: JD, company: null, profile: EMPTY_PROFILE }, { ask: async (p) => (prompts.push(p), answers.shift()!) });
  assert.ok(ok.ok);
  assert.equal(prompts.length, 2);
  assert.ok(/rejected/i.test(prompts[1]));

  const bad = await generatePlan({ description: JD, company: null, profile: EMPTY_PROFILE }, { ask: async () => JSON.stringify({ rounds: [] }) });
  assert.equal(bad.ok, false);
  assert.ok(!bad.ok && bad.error.length > 10);

  const down = await generatePlan({ description: JD, company: null, profile: EMPTY_PROFILE }, { ask: async () => { throw new Error("claude not found"); } });
  assert.equal(down.ok, false);
  assert.ok(!down.ok && /claude/i.test(down.error));
});
