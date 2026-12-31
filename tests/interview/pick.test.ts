import { test } from "node:test";
import assert from "node:assert/strict";
import { PROBLEMS, PATTERN_CUE } from "../../lib/problems/problems";
import { DEFAULT_PROGRESS, type Progress } from "../../lib/progress/progress";
import { pickDsa } from "../../lib/interview/interviewPick";

type Get = (id: string) => Progress;
const rank = { Easy: 0, Medium: 1, Hard: 2 } as Record<string, number>;
const none: Get = () => ({ ...DEFAULT_PROGRESS });
/** A seeded random generator, so every run of these tests sees the same draws. */
function seeded(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const byId = new Map(PROBLEMS.map((p) => [p.id, p]));
const picks = (n: number, opts: Parameters<typeof pickDsa>[0]) => {
  const random = seeded(7);
  return Array.from({ length: n }, () => byId.get(pickDsa({ ...opts, random }).topic.ref!)!);
};

test("a pick is a real problem with the topic the round needs", () => {
  const { topic, brief } = pickDsa({ get: none, ceiling: "hard", random: seeded(1) });
  const p = byId.get(topic.ref!)!;
  assert.ok(p);
  assert.equal(topic.kind, "problem");
  assert.equal(topic.title, `${p.lcNumber}. ${p.title}`);
  assert.ok(topic.hints.length >= 1 && topic.hints.every((h) => h.length > 0));
  assert.ok(brief.length > 50);
});

test("the difficulty ceiling is never exceeded", () => {
  for (const ceiling of ["easy", "medium", "hard"] as const) {
    const max = { easy: 0, medium: 1, hard: 2 }[ceiling];
    for (const p of picks(150, { get: none, ceiling })) assert.ok(rank[p.difficulty] <= max, `${p.title} is ${p.difficulty} under ${ceiling}`);
  }
});

test("weak patterns come up far more often than strong ones", () => {
  const weak = "Sliding Window";
  const get: Get = (id) => {
    const p = byId.get(id)!;
    return { ...DEFAULT_PROGRESS, status: p.pattern === weak ? "TODO" : "DONE" };
  };
  const fromWeak = picks(300, { get, ceiling: "hard" }).filter((p) => p.pattern === weak).length;
  // without the bias, one pattern of 33 would give about 3%
  assert.ok(fromWeak > 90, `only ${fromWeak} of 300 came from the weak pattern`);
});

test("a problem I flagged is preferred over its unflagged neighbours", () => {
  const flagged = PROBLEMS.find((p) => p.pattern === "Stack" && p.difficulty === "Medium")!;
  const get: Get = (id) => ({ ...DEFAULT_PROGRESS, revisit: id === flagged.id });
  const count = picks(2000, { get, ceiling: "hard" }).filter((p) => p.id === flagged.id).length;
  // an unflagged problem comes up about 2000 / 469 = 4 times
  assert.ok(count >= 20, `flagged problem came up ${count} times of 2000`);
});

test("a problem I already solved is rarely repeated in a blind round", () => {
  const solvedIds = new Set(PROBLEMS.filter((_, i) => i % 2 === 0).map((p) => p.id));
  const get: Get = (id) => ({ ...DEFAULT_PROGRESS, status: solvedIds.has(id) ? "DONE" : "TODO" });
  const repeats = picks(300, { get, ceiling: "hard" }).filter((p) => solvedIds.has(p.id)).length;
  assert.ok(repeats < 60, `${repeats} of 300 picks were already solved`);
});

test("problems used in recent interviews are skipped, unless nothing else is left", () => {
  const avoid = PROBLEMS.slice(0, 40).map((p) => p.id);
  for (const p of picks(100, { get: none, ceiling: "hard", avoid })) assert.ok(!avoid.includes(p.id));
  const easy = PROBLEMS.filter((p) => p.difficulty === "Easy").map((p) => p.id);
  const only = pickDsa({ get: none, ceiling: "easy", avoid: easy, random: seeded(3) });
  assert.ok(only.topic.ref && easy.includes(only.topic.ref)); // everything is avoided: still answers
});

test("the brief gives the interviewer the approach and pitfalls, not a script to read out", () => {
  const { topic, brief } = pickDsa({ get: none, ceiling: "hard", random: seeded(5) });
  const p = byId.get(topic.ref!)!;
  assert.ok(brief.includes(String(p.lcNumber)) && brief.includes(p.title));
  assert.ok(brief.includes(p.pattern));
  assert.ok(brief.includes(p.mechanic));
  assert.ok(PATTERN_CUE[p.pattern] && brief.includes(PATTERN_CUE[p.pattern]));
});

test("the same draw gives the same problem", () => {
  const a = pickDsa({ get: none, ceiling: "hard", random: seeded(42) });
  const b = pickDsa({ get: none, ceiling: "hard", random: seeded(42) });
  assert.deepEqual(a, b);
});
// ---------- design and final rounds, chosen topics ----------

import { RESOURCE_DOMAINS, allTopics, topicProgressId } from "../../lib/learn/resources/index";
import { designTargets, pickFinal, pickTopic, type PickContext } from "../../lib/interview/interviewPick";
import { EMPTY_PROFILE, type Profile } from "../../lib/interview/interviewTypes";

const domainTopics = (key: string) => new Map(allTopics(RESOURCE_DOMAINS.find((d) => d.key === key)!).map((t) => [t.id, t]));
const DONE: Progress = { ...DEFAULT_PROGRESS, status: "DONE", confidence: 5 };

const QUESTION = JSON.stringify({
  title: "Design a booking system for a chain of climbing gyms",
  scenario: "A climbing gym chain wants members to book sessions and rent gear online. Walk me through how you would design it.",
  note: "A strong answer separates sessions, members and gear, and handles double booking. Probe capacity limits and cancellations.",
});

/** A fake Claude: answers every question with `answer` and remembers what it was asked. */
function fakeAsk(answer: string | (() => string) = QUESTION) {
  const prompts: string[] = [];
  return { prompts, ask: async (p: string) => (prompts.push(p), typeof answer === "function" ? answer() : answer) };
}

test("design targets are real topics of the matching resource domain: a main one and a second, different one", () => {
  for (const type of ["lld", "hld"] as const) {
    const known = domainTopics(type);
    for (let seed = 1; seed <= 20; seed++) {
      const targets = designTargets(type, { get: none, random: seeded(seed) });
      assert.equal(targets.length, 2);
      assert.notEqual(targets[0].ref, targets[1].ref);
      for (const t of targets) {
        assert.match(t.ref, new RegExp(`^r-${type}-`));
        const topic = known.get(t.ref.slice(`r-${type}-`.length));
        assert.ok(topic, t.ref);
        assert.equal(t.title, topic!.title);
      }
    }
  }
});

test("the topics I have covered least come first", () => {
  for (const type of ["lld", "hld"] as const) {
    const open = topicProgressId(type, [...domainTopics(type).keys()][3]);
    const get: Get = (id) => (id === open ? { ...DEFAULT_PROGRESS } : DONE);
    const random = seeded(11);
    const counts = new Map<string, number>();
    for (let i = 0; i < 300; i++) {
      const ref = designTargets(type, { get, random })[0].ref;
      counts.set(ref, (counts.get(ref) ?? 0) + 1);
    }
    assert.equal([...counts.entries()].sort((a, b) => b[1] - a[1])[0][0], open, JSON.stringify([...counts]));
  }
});

test("topics used by recent interviews come up less", () => {
  const all = [...domainTopics("hld").keys()].map((id) => topicProgressId("hld", id));
  const avoid = all.slice(1);
  const random = seeded(5);
  let first = 0;
  for (let i = 0; i < 200; i++) if (designTargets("hld", { get: none, avoid, random })[0].ref === all[0]) first++;
  assert.ok(first >= 2 * (200 / all.length), `the one fresh topic should come up at least twice as often as an even draw (${(200 / all.length).toFixed(1)}), got ${first} of 200`);
});

const PROFILE: Profile = {
  role: "Backend developer",
  level: "Mid level, 3 years",
  companyStyle: "Product startup",
  about: "I like fixing slow queries.",
  projects: [
    { name: "Ledger service", summary: "Moved payments to double-entry bookkeeping.", stack: ["Java", "Spring Boot", "PostgreSQL"] },
    { name: "Search revamp", summary: "Cut p95 search latency from 900 ms to 200 ms.", stack: ["Elasticsearch", "Kafka"] },
  ],
};
const ctxWith = (ask: PickContext["ask"], over: Partial<PickContext> = {}): PickContext => ({ get: none, ceiling: "hard", profile: PROFILE, random: seeded(2), ask, ...over });

test("a design round asks Claude for a fresh question and uses what it writes", async () => {
  for (const type of ["lld", "hld"] as const) {
    const claude = fakeAsk();
    const picked = await pickTopic(type, { kind: "auto" }, ctxWith(claude.ask));
    assert.ok(!("error" in picked));
    if ("error" in picked) return;
    assert.equal(claude.prompts.length, 1);
    assert.equal(picked.topic.kind, "resource");
    assert.equal(picked.topic.title, "Design a booking system for a chain of climbing gyms");
    assert.match(picked.topic.ref!, new RegExp(`^r-${type}-`));
    assert.ok(picked.brief.includes("climbing gym chain wants members"), "the scenario is in the hidden notes");
    assert.ok(picked.brief.includes("double booking"), "so are the interviewer notes");
    assert.ok(picked.topic.hints.length >= 1);
  }
});

test("the questions of earlier interviews are given to Claude so it does not repeat them", async () => {
  const claude = fakeAsk();
  const avoid = ["Design a parking lot", "Design a notification service"];
  await pickTopic("lld", { kind: "auto" }, ctxWith(claude.ask, { avoid }));
  for (const t of avoid) assert.ok(claude.prompts[0].includes(t), t);
});

test("a question too close to an earlier one is sent back with the reason, and the new answer is used", async () => {
  const repeat = JSON.stringify({ title: "Design a parking lot system", scenario: "x".repeat(60), note: "y".repeat(60) });
  const answers = [repeat, QUESTION];
  const claude = fakeAsk(() => answers.shift()!);
  const picked = await pickTopic("lld", { kind: "auto" }, ctxWith(claude.ask, { avoid: ["Design a parking lot"] }));
  assert.equal(claude.prompts.length, 2);
  assert.match(claude.prompts[1], /too close to|repeat/i);
  assert.ok(!("error" in picked) && picked.topic.title === "Design a booking system for a chain of climbing gyms");
});

test("when Claude cannot write a question, the round still works: the interviewer invents one from the topics", async () => {
  for (const ask of [async () => Promise.reject(new Error("Claude is not installed")), async () => "not json at all", undefined]) {
    const picked = await pickTopic("hld", { kind: "auto" }, ctxWith(ask));
    assert.ok(!("error" in picked));
    if ("error" in picked) return;
    assert.equal(picked.topic.kind, "resource");
    assert.match(picked.topic.ref!, /^r-hld-/);
    assert.ok(picked.topic.title.length > 5);
    assert.match(picked.brief, /invent|think of/i);
    assert.doesNotMatch(picked.brief, /undefined|null/);
  }
});

test("a topic I chose is the main one Claude must exercise; a title I typed needs no Claude at all", async () => {
  const claude = fakeAsk();
  const ref = topicProgressId("hld", "caching");
  const chosen = await pickTopic("hld", { kind: "resource", ref }, ctxWith(claude.ask));
  assert.ok(!("error" in chosen));
  if (!("error" in chosen)) assert.equal(chosen.topic.ref, ref);
  assert.ok(claude.prompts[0].includes(domainTopics("hld").get("caching")!.title));

  const typed = fakeAsk();
  const free = await pickTopic("lld", { kind: "free", title: "Design a chess game" }, ctxWith(typed.ask));
  assert.ok(!("error" in free));
  if (!("error" in free)) assert.equal(free.topic.title, "Design a chess game");
  assert.equal(typed.prompts.length, 0);

  assert.ok("error" in (await pickTopic("hld", { kind: "resource", ref: "r-hld-nope" }, ctxWith(claude.ask))));
  assert.ok("error" in (await pickTopic("lld", { kind: "resource", ref }, ctxWith(claude.ask))), "an hld topic does not fit an lld round");
  assert.ok("error" in (await pickTopic("dsa", { kind: "resource", ref }, ctxWith(claude.ask))));
});

test("the final round is built from my profile: role, level, projects and their stack", () => {
  const { topic, brief } = pickFinal(PROFILE);
  assert.equal(topic.kind, "free");
  for (const piece of ["Backend developer", "Mid level, 3 years", "Product startup", "Ledger service", "double-entry bookkeeping", "Spring Boot", "Search revamp", "Elasticsearch", "fixing slow queries"]) {
    assert.ok(brief.includes(piece), `the brief should mention ${piece}`);
  }
  assert.ok(topic.hints.includes("Ledger service"));
  assert.doesNotMatch(brief, /tell me about a time/i, "no canned behavioural question bank");
});

test("with an empty profile the final round still works, with a generic brief", () => {
  const { topic, brief } = pickFinal(EMPTY_PROFILE);
  assert.equal(topic.kind, "free");
  assert.doesNotMatch(brief, /undefined|null|\[object/);
  assert.match(brief, /has not filled/i);
});

test("a chosen DSA problem is used as chosen, an unknown one is refused, and automatic follows the round type", async () => {
  const claude = fakeAsk();
  const p = PROBLEMS[10];
  const chosen = await pickTopic("dsa", { kind: "problem", ref: p.id }, ctxWith(claude.ask));
  assert.ok(!("error" in chosen) && chosen.topic.ref === p.id);
  assert.ok("error" in (await pickTopic("dsa", { kind: "problem", ref: "p-nope" }, ctxWith(claude.ask))));
  assert.ok("error" in (await pickTopic("hld", { kind: "problem", ref: p.id }, ctxWith(claude.ask))));
  const free = await pickTopic("final", { kind: "free", title: "The migration I led" }, ctxWith(claude.ask));
  assert.ok(!("error" in free) && free.brief.includes("The migration I led"));
  for (const type of ["dsa", "lld", "hld", "final"] as const) {
    const r = await pickTopic(type, { kind: "auto" }, ctxWith(fakeAsk().ask));
    assert.ok(!("error" in r), type);
    if (!("error" in r)) assert.equal(r.topic.kind, { dsa: "problem", lld: "resource", hld: "resource", final: "free" }[type]);
  }
});
