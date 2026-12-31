import { test } from "node:test";
import assert from "node:assert/strict";
import { createRounds } from "../../lib/interview/interviewCreate";
import { parseBuild } from "../../lib/interview/interviewBuild";
import { DEFAULT_PROGRESS } from "../../lib/progress/progress";
import { DEFAULT_SETTINGS, EMPTY_PROFILE } from "../../lib/interview/interviewTypes";

const build = (body: unknown) => {
  const r = parseBuild(body);
  assert.ok(r.ok, r.ok ? "" : r.error);
  return (r as Extract<typeof r, { ok: true }>).value;
};

/** A fake Claude that writes a different design question each time it is asked, and remembers the prompts. */
function writer() {
  const prompts: string[] = [];
  let n = 0;
  return {
    prompts,
    ask: async (p: string) => {
      prompts.push(p);
      n++;
      return JSON.stringify({ title: `Design a ${["greenhouse monitor", "tool library", "ferry timetable", "podcast host"][n % 4]} number ${n}`, scenario: "s".repeat(60), note: "n".repeat(60) });
    },
  };
}
const ctx = (ask: (p: string) => Promise<string>, over = {}) => ({ get: () => ({ ...DEFAULT_PROGRESS }), profile: EMPTY_PROFILE, settings: DEFAULT_SETTINGS, avoid: [] as string[], ask, ...over });

test("a full loop becomes four pending rounds in order, each with its topic and hidden notes", async () => {
  const claude = writer();
  const made = await createRounds(build({ preset: "full" }), ctx(claude.ask));
  assert.ok(made.ok);
  if (!made.ok) return;
  assert.deepEqual(made.rounds.map((r) => [r.i, r.type, r.status, r.timeBoxMin]), [[0, "dsa", "pending", 45], [1, "lld", "pending", 45], [2, "hld", "pending", 45], [3, "final", "pending", 30]]);
  assert.deepEqual(made.rounds.map((r) => r.topic.kind), ["problem", "resource", "resource", "free"]);
  assert.ok(made.rounds.every((r) => r.brief.length > 50));
  assert.deepEqual(made.rounds.map((r) => r.workspace.kind), ["code", "text", "canvas", "none"]);
  assert.equal(claude.prompts.length, 2, "one question is written for each design round, and no other round asks Claude");
});

test("two design rounds of the same type do not get the same question: the second is told about the first", async () => {
  const claude = writer();
  const made = await createRounds(build({ preset: "custom", rounds: [{ type: "hld" }, { type: "hld" }, { type: "lld" }] }), ctx(claude.ask));
  assert.ok(made.ok);
  if (!made.ok) return;
  const titles = made.rounds.map((r) => r.topic.title);
  assert.equal(new Set(titles).size, 3);
  const hldPrompts = claude.prompts.filter((p) => /high-level/.test(p));
  assert.equal(hldPrompts.length, 2);
  assert.ok(hldPrompts[1].includes(titles[0]), "the second hld prompt lists the first question");
});

test("earlier interviews' questions are passed on to every prompt", async () => {
  const claude = writer();
  await createRounds(build({ preset: "design" }), ctx(claude.ask, { avoid: ["Design a parking lot", "Design a URL shortener"] }));
  assert.equal(claude.prompts.length, 2);
  for (const p of claude.prompts) assert.ok(p.includes("Design a parking lot") && p.includes("Design a URL shortener"));
});

test("a chosen topic that does not exist is refused with the round number", async () => {
  const claude = writer();
  const made = await createRounds(build({ preset: "custom", rounds: [{ type: "dsa" }, { type: "dsa", topic: { kind: "problem", ref: "p-nope" } }] }), ctx(claude.ask));
  assert.equal(made.ok, false);
  if (!made.ok) assert.match(made.error, /^Round 2:.*p-nope/);
});

test("the ceiling of a round overrides the loop's, and Claude failing does not stop the loop being made", async () => {
  const made = await createRounds(build({ preset: "custom", rounds: [{ type: "dsa", ceiling: "easy" }, { type: "hld" }] }), ctx(async () => Promise.reject(new Error("down"))));
  assert.ok(made.ok);
  if (!made.ok) return;
  assert.equal(made.rounds[1].topic.kind, "resource");
  assert.match(made.rounds[1].brief, /invent/i);
});
