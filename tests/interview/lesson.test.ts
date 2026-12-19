import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { applyOp, emptyScene, sceneAt } from "../../lib/lesson/scene";
import { serializeLesson } from "../../lib/lesson/serialize";
import { validateLesson } from "../../lib/lesson/validate";
import type { Lesson } from "../../lib/lesson/types";
import { HEIGHTS, buildContainerWater } from "../../scripts/lessons/container-water";

const FILE = path.join(__dirname, "..", "..", "content", "lessons", "DSA", "container-with-most-water.json");

/** A small valid lesson to break in different ways. */
const base = (): Lesson => ({
  version: 1,
  id: "tiny",
  title: "Tiny",
  summary: "Two boxes and a pointer.",
  steps: [
    { say: "Two boxes.", ops: [{ id: "a", kind: "box", value: 3 }, { id: "b", kind: "box", value: 5 }] },
    { say: "A pointer.", ops: [{ id: "p", kind: "pointer", at: "a", label: "L" }] },
    { say: "It moves.", ops: [{ id: "p", at: "b" }] },
  ],
});
const errorsOf = (l: unknown) => {
  const c = validateLesson(l);
  return c.ok ? [] : c.errors;
};

test("a valid lesson passes", () => {
  assert.equal(validateLesson(base()).ok, true);
});

test("the scene at a step is every operation up to it", () => {
  const l = base();
  const at1 = sceneAt(l, 1);
  assert.deepEqual(at1.nodes.map((n) => n.id), ["a", "b", "p"]);
  assert.equal(at1.nodes.find((n) => n.id === "p")?.kind === "pointer" && (at1.nodes.find((n) => n.id === "p") as { at: string }).at, "a");
  assert.equal((sceneAt(l, 2).nodes.find((n) => n.id === "p") as { at: string }).at, "b");
});

test("removing a box takes what points at it away", () => {
  let s = emptyScene();
  for (const op of base().steps.flatMap((x) => x.ops)) s = applyOp(s, op);
  s = applyOp(s, { id: "b", gone: true });
  assert.deepEqual(s.nodes.map((n) => n.id), ["a"]);
});

test("a chip value written as a number is kept as text, a box value stays a number", () => {
  let s = applyOp(emptyScene(), { id: "c", kind: "chip", label: "n", value: 5 });
  s = applyOp(s, { id: "b", kind: "box", value: 5 });
  assert.equal((s.nodes[0] as { value: unknown }).value, "5");
  assert.equal((s.nodes[1] as { value: unknown }).value, 5);
});

test("the validator says where and what", () => {
  const cases: Array<[string, (l: Lesson) => void, RegExp]> = [
    ["a symbol in the spoken line", (l) => (l.steps[0].say = "Area = 3 × 4."), /Step 1: `say` has a symbol/],
    ["an unknown id used as a target", (l) => (l.steps[1].ops[0] = { id: "p", kind: "pointer", at: "zzz", label: "L" }), /Step 2, op 1: pointer "p" needs `at`/],
    ["creating without a kind", (l) => (l.steps[1].ops[0] = { id: "q", at: "a" }), /needs a `kind`/],
    ["a prop the kind does not have", (l) => (l.steps[0].ops[0] = { id: "a", kind: "box", value: 3, colour: "red" }), /a box has no `colour`/],
    ["a bad tone", (l) => (l.steps[0].ops[0] = { id: "a", kind: "box", value: 3, tone: "pink" }), /tone "pink"/],
    ["a kind that changes", (l) => (l.steps[2].ops[0] = { id: "p", kind: "box", value: 1 }), /a kind cannot change/],
    ["a bad id", (l) => (l.steps[0].ops[0] = { id: "Bad Id", kind: "box", value: 3 }), /id "Bad Id"/],
    ["removing what is not there", (l) => l.steps[2].ops.push({ id: "nope", gone: true }), /does not exist at this point/],
    ["a negative height", (l) => (l.steps[0].ops[0] = { id: "a", kind: "box", value: -1 }), /needs `value`/],
    ["too few steps", (l) => (l.steps = l.steps.slice(0, 2)), /3 to 40 steps/],
    ["unpaired backticks", (l) => l.steps[2].ops.push({ id: "t", kind: "text", text: "a `b" }), /backticks must come in pairs/],
  ];
  for (const [name, mutate, expected] of cases) {
    const l = base();
    mutate(l);
    const errs = errorsOf(l);
    assert.ok(errs.some((e) => expected.test(e)), `${name}: ${expected} not in ${JSON.stringify(errs)}`);
  }
});

test("a band over a box that does not exist is refused", () => {
  const l = base();
  l.steps[2].ops.push({ id: "w", kind: "band", from: "a", to: "gone-box", level: 2 });
  assert.ok(errorsOf(l).some((e) => /band "w" needs `to`/.test(e)));
});

// ---- the sample lesson ----------------------------------------------------------------------------------------------

const lesson = JSON.parse(fs.readFileSync(FILE, "utf8")) as Lesson;

test("the Container With Most Water file is valid", () => {
  const c = validateLesson(lesson);
  assert.equal(c.ok, true, c.ok ? "" : c.errors.join("\n"));
  assert.equal(lesson.id, "container-with-most-water");
});

test("the file is exactly what its generator writes (run npx tsx scripts/lessons/container-water.ts after changing it)", () => {
  assert.equal(fs.readFileSync(FILE, "utf8"), serializeLesson(buildContainerWater()));
});

test("every number in the lesson is one the algorithm computed", () => {
  // brute force over every pair gives the true answer
  let truth = 0;
  for (let i = 0; i < HEIGHTS.length; i++) for (let j = i + 1; j < HEIGHTS.length; j++) truth = Math.max(truth, Math.min(HEIGHTS[i], HEIGHTS[j]) * (j - i));

  const chip = (step: number, id: string) => (sceneAt(lesson, step).nodes.find((n) => n.id === id) as { value: string } | undefined)?.value;
  const last = lesson.steps.length - 1;
  assert.equal(Number(chip(last, "cbest") ?? chip(last, "carea")), truth);

  // at every step that shows a pair, the area on screen is min height times the gap between the pointers
  let pairs = 0;
  for (let i = 0; i <= last; i++) {
    const s = sceneAt(lesson, i);
    const get = (id: string) => s.nodes.find((n) => n.id === id) as { at?: string; value?: string | number; level?: number } | undefined;
    const pl = get("pl")?.at;
    const pr = get("pr")?.at;
    const area = get("carea")?.value;
    if (!pl || !pr || area === undefined) continue;
    const l = Number(pl.slice(1));
    const r = Number(pr.slice(1));
    assert.equal(Number(area), Math.min(HEIGHTS[l], HEIGHTS[r]) * (r - l), `step ${i + 1}: area for pointers ${l} and ${r}`);
    pairs++;
  }
  assert.ok(pairs >= 7, `only ${pairs} steps showed a pair`);
});

test("the best never goes down, and the pointers only move inward", () => {
  let best = 0;
  let l = -1;
  let r = Infinity;
  lesson.steps.forEach((_, i) => {
    const s = sceneAt(lesson, i);
    const get = (id: string) => s.nodes.find((n) => n.id === id) as { at?: string; value?: string } | undefined;
    if (get("cbest")) {
      const b = Number(get("cbest")!.value);
      assert.ok(b >= best, `step ${i + 1}: best fell from ${best} to ${b}`);
      best = b;
    }
    if (get("pl") && get("pr")) {
      const nl = Number(get("pl")!.at!.slice(1));
      const nr = Number(get("pr")!.at!.slice(1));
      assert.ok(nl >= l && nr <= r, `step ${i + 1}: a pointer moved outward`);
      l = nl;
      r = nr;
    }
  });
});

test("the spoken lines are short enough for one breath of the voice", () => {
  for (const [i, s] of lesson.steps.entries()) assert.ok(s.say.length <= 280, `step ${i + 1} is ${s.say.length} characters`);
});
