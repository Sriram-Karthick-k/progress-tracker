import { test } from "node:test";
import assert from "node:assert/strict";
import { designPrompt, generateDesign, similarTitle, validateDesign } from "../../lib/interview/interviewDesign";
import { EMPTY_PROFILE } from "../../lib/interview/interviewTypes";

const targets = [
  { ref: "r-hld-caching", title: "Caching", blurb: "Where to cache, eviction and invalidation." },
  { ref: "r-hld-queues", title: "Queues and async work" },
];
const good = {
  title: "Design a booking system for a chain of climbing gyms",
  scenario: "A climbing gym chain wants members to book sessions and rent gear online. Walk me through how you would design it.",
  note: "A strong answer separates sessions, members and gear, and prevents double booking. Probe capacity limits and cancellations.",
};

test("similar titles: the same system in other words is a repeat, a different system is not", () => {
  assert.equal(similarTitle("Design a parking lot", "design a parking lot!"), true);
  assert.equal(similarTitle("Design a parking lot", "Design a parking lot system"), true);
  assert.equal(similarTitle("Design a chat application", "Design a chat app"), true);
  assert.equal(similarTitle("Design a chat application", "Design a ride sharing service"), false);
  assert.equal(similarTitle("Design a rate limiter", "Design a notification service"), false);
  assert.equal(similarTitle("Design a system", "Design a service"), false, "titles with nothing to compare are not called repeats");
});

test("the prompt carries the topics, the earlier questions, the company style and the JSON shape", () => {
  const p = designPrompt({ type: "hld", targets, avoid: ["Design a parking lot", "Design a URL shortener"], profile: { ...EMPTY_PROFILE, companyStyle: "Fintech scale-up" } });
  for (const piece of ["Caching", "Where to cache", "Queues and async work", "Design a parking lot", "Design a URL shortener", "Fintech scale-up", "high-level"]) assert.ok(p.includes(piece), piece);
  assert.match(p, /JSON/);
  assert.match(p, /different from every earlier|not repeat|repeat/i);
  assert.match(designPrompt({ type: "lld", targets, avoid: [], profile: EMPTY_PROFILE }), /low-level/);
});

test("with nothing to avoid and no company style, the prompt says neither", () => {
  const p = designPrompt({ type: "lld", targets, avoid: [], profile: EMPTY_PROFILE });
  assert.doesNotMatch(p, /Earlier questions/);
  assert.doesNotMatch(p, /Company style/);
});

test("a rejected answer's reasons go back in the next prompt", () => {
  const p = designPrompt({ type: "hld", targets, avoid: [], profile: EMPTY_PROFILE, rejected: ["title is too close to an earlier question"] });
  assert.match(p, /rejected/i);
  assert.ok(p.includes("too close to an earlier question"));
});

test("a good question is accepted; wrong shapes and sizes are refused with reasons", () => {
  assert.deepEqual(validateDesign(good, []), { ok: true, value: good });
  const refused = (over: Record<string, unknown>) => {
    const v = validateDesign({ ...good, ...over }, []);
    assert.equal(v.ok, false, JSON.stringify(over).slice(0, 80));
    return v.ok ? "" : v.errors.join(" ");
  };
  assert.match(refused({ title: "Parking lot" }), /Design/);
  assert.match(refused({ title: "Design x" }), /title/i);
  assert.match(refused({ title: "Design " + "a ".repeat(60) }), /title/i);
  assert.match(refused({ scenario: "short" }), /scenario/i);
  assert.match(refused({ note: undefined }), /note/i);
  assert.match(refused({ scenario: 5 }), /scenario/i);
  assert.equal(validateDesign("nope", []).ok, false);
  assert.equal(validateDesign(null, []).ok, false);
});

test("a repeat of an earlier question is refused and names it", () => {
  const v = validateDesign({ ...good, title: "Design a parking lot system" }, ["Design a parking lot"]);
  assert.equal(v.ok, false);
  if (!v.ok) assert.match(v.errors.join(" "), /Design a parking lot/);
});

test("generateDesign gives the question, or null when Claude cannot give a fresh valid one", async () => {
  const q = await generateDesign({ type: "hld", targets, avoid: [], profile: EMPTY_PROFILE }, { ask: async () => JSON.stringify(good) });
  assert.deepEqual(q, good);
  assert.equal(await generateDesign({ type: "hld", targets, avoid: [], profile: EMPTY_PROFILE }, { ask: async () => "garbage" }), null);
  assert.equal(await generateDesign({ type: "hld", targets, avoid: [], profile: EMPTY_PROFILE }, { ask: async () => Promise.reject(new Error("down")) }), null);
  const fenced = "Here is the question:\n```json\n" + JSON.stringify(good) + "\n```";
  assert.deepEqual(await generateDesign({ type: "hld", targets, avoid: [], profile: EMPTY_PROFILE }, { ask: async () => fenced }), good);
});
