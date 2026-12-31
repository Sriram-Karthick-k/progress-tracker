import test from "node:test";
import assert from "node:assert/strict";
import { previewOf } from "../../lib/lesson/preview";
import { getLesson } from "../../lib/lesson/lessons";

test("preview: a box lesson is drawn as bars, tallest bar full height, none lost", () => {
  const entry = getLesson("container-with-most-water");
  assert.ok(entry?.lesson, "the seeded DSA lesson is valid");
  const p = previewOf(entry.lesson);
  assert.equal(p.kind, "bars");
  if (p.kind !== "bars") return;
  assert.ok(p.bars.length >= 3);
  assert.equal(Math.max(...p.bars.map((b) => b.h)), 1);
  assert.ok(p.bars.every((b) => b.h >= 0.04 && b.h <= 1), "every bar is visible and fits");
});

test("preview: a diagram lesson shows its busiest scene, links join parts that are in it, and the view holds every part", () => {
  const entry = getLesson("url-shortener");
  assert.ok(entry?.lesson, "the seeded HLD lesson is valid");
  const p = previewOf(entry.lesson);
  assert.equal(p.kind, "diagram");
  if (p.kind !== "diagram") return;
  assert.ok(p.parts.length >= 4, "the busiest scene has several components");
  assert.ok(p.links.length >= 2);
  const { view } = p;
  assert.ok(view.w > 0 && view.h > 0);
  for (const part of p.parts) {
    assert.ok(part.x >= view.x && part.x <= view.x + view.w, "part inside the view, across");
    assert.ok(part.y >= view.y && part.y <= view.y + view.h, "part inside the view, down");
  }
  for (const l of p.links) {
    for (const [x, y] of [[l.x1, l.y1], [l.x2, l.y2]]) assert.ok(x >= view.x && x <= view.x + view.w && y >= view.y && y <= view.y + view.h, "link ends inside the view");
  }
});

test("preview: a lesson with nothing drawn has no picture", () => {
  assert.deepEqual(previewOf({ steps: [] }), { kind: "none" });
});
