import test from "node:test";
import assert from "node:assert/strict";
import { CANVAS, cellCentre, edgeEnds, gridOf, nearOnSegment, nodeRadius, pointAt } from "../../lib/lesson/canvas";
import { cell, edge, node, shape } from "../../lib/lesson/build";
import { previewOf } from "../../lib/lesson/preview";
import { allScenes, sceneAt } from "../../lib/lesson/scene";
import type { Lesson, Op } from "../../lib/lesson/types";
import { validateLesson } from "../../lib/lesson/validate";
import { authoringExamples } from "./lessonFixtures";

/** A lesson whose steps are the given op lists (each with a line to say). */
const lessonOf = (...steps: Op[][]): Lesson => ({ version: 1, id: "canvas-test", title: "Canvas test", summary: "A test.", steps: steps.map((ops, i) => ({ say: `Step ${i + 1}.`, ops })) });
const padded = (...steps: Op[][]) => lessonOf(...steps, [], []); // at least three steps
const errorsOf = (l: Lesson): string[] => {
  const c = validateLesson(l);
  return c.ok ? [] : c.errors;
};
const ok = (l: Lesson) => assert.deepEqual(errorsOf(l), []);
const has = (l: Lesson, re: RegExp) => {
  const e = errorsOf(l);
  assert.ok(e.some((m) => re.test(m)), `${re} in: ${e.join(" | ") || "(no errors)"}`);
};

const triangle: Op[] = [node("a", "A", 10, 50), node("b", "B", 50, 10), node("c", "C", 50, 90), edge("e1", "a", "b", { label: 4 }), edge("e2", "b", "c"), edge("e3", "a", "c", { arrows: "to" })];

test("canvas: a graph with weights and a table are valid; numbers are fine where text is meant", () => {
  ok(padded(triangle));
  ok(padded([cell("c00", 0, 0, 0), cell("c01", "", 0, 1), cell("c10", 7, 1, 0, { tone: "accent" }), cell("c11", "ab", 1, 1)]));
  const scene = sceneAt(padded(triangle), 0);
  const labels = scene.nodes.filter((n) => n.kind === "node" || n.kind === "edge").map((n) => (n as { label?: string }).label);
  assert.deepEqual(labels, ["A", "B", "C", "4", undefined, undefined], "a weight written as a number is kept as text");
  const raw: Op[] = [{ id: "n1", kind: "node", label: 5 as unknown as string, x: 20, y: 50 }, { id: "n2", kind: "node", label: 6, x: 70, y: 50 }];
  ok(padded(raw));
});

test("canvas: the layout rules say what to move", () => {
  has(padded([node("a", "A", 10, 50), node("b", "B", 12, 50)]), /nodes "a" and "b" overlap/);
  has(padded([node("a", "A", 10, 50), node("b", "B", 50, 50), node("c", "C", 90, 50), edge("e", "a", "c")]), /edge "e" from "a" to "c" passes through node "b"/);
  has(padded([node("a", "A", 10, 20), node("b", "B", 50, 20), edge("e1", "a", "b"), edge("e2", "b", "a")]), /repeats a connection/);
  has(padded([node("a", "A", 10, 50), node("b", "B", 50, 50), cell("c", 1, 0, 0)]), /nodes or a table of cells, not both/);
  has(padded([cell("c1", 1, 0, 0), cell("c2", 2, 0, 0)]), /two cells are at row 0, column 0/);
  has(padded([node("a", "A", 10, 50), node("b", "B", 50, 50), { id: "bx", kind: "box", value: 3 }]), /either boxes or components or a canvas drawing/);
  // the same nodes, spread apart, are fine
  ok(padded([node("a", "A", 10, 50), node("b", "B", 50, 50), node("c", "C", 90, 50), edge("e", "a", "b"), edge("f", "b", "c")]));
});

test("canvas: every prop is checked, with the reason", () => {
  has(padded([{ id: "n", kind: "node", label: "toolongname", x: 10, y: 10 }, node("m", "M", 60, 60)]), /node "n" needs a `label` of at most 6/);
  has(padded([{ id: "n", kind: "node", label: "A", x: 120, y: 10 }, node("m", "M", 60, 60)]), /node "n" needs `x`/);
  has(padded([{ id: "n", kind: "node", label: "A", x: 10, y: 10, shape: "hexagon" }, node("m", "M", 60, 60)]), /`shape` is one of circle, square, diamond/);
  has(padded([node("a", "A", 10, 50), edge("e", "a", "nope")]), /edge "e" needs `to`, the id of a node that exists/);
  has(padded([node("a", "A", 10, 50), node("b", "B", 60, 50), { id: "e", kind: "edge", from: "a", to: "b", arrows: "up" }]), /`arrows` is "to", "both" or "none"/);
  has(padded([{ id: "c", kind: "cell", text: "123456789", row: 0, col: 0 }]), /cell "c" needs `text`/);
  has(padded([{ id: "c", kind: "cell", text: "1", row: 0, col: 12 }]), /`col`, a whole number from 0 to 11/);
  has(padded([{ id: "c", kind: "cell", text: "1", row: 1.5, col: 0 }]), /`row`, a whole number/);
  has(padded([shape("r", "rect", 50, 50)]), /rect "r" needs `w` and `h`/);
  has(padded([shape("l", "line", 10, 10)]), /line "l" needs `x2` and `y2`/);
  has(padded([shape("l", "label", 10, 10)]), /label "l" needs `text`/);
  has(padded([{ id: "n", kind: "node", label: "A", x: 10, y: 10, size: 3 }, node("m", "M", 60, 60)]), /a node has no `size`/);
  has(padded([node("a", "A", 10, 50), { id: "p", kind: "pointer", at: "ghost", label: "i" }]), /pointer "p" needs `at`, the id of a box, node or cell that exists/);
});

test("canvas: what fits at once", () => {
  const many = Array.from({ length: 19 }, (_, i) => node(`n${i}`, i, 4 + (i % 10) * 10, i < 10 ? 20 : 70));
  has(padded(many), /at most 18 nodes fit/);
  const cells = Array.from({ length: 73 }, (_, i) => cell(`c${i}`, i, Math.floor(i / 12), i % 12));
  has(padded(cells), /at most 72 cells fit/);
  has(padded(Array.from({ length: 15 }, (_, i) => shape(`s${i}`, "label", 5 + i * 6, 50, { text: "x" }))), /at most 14 shapes fit/);
});

test("canvas: removing a node takes its edges and its pointers with it; a pointer can follow a node or a cell", () => {
  const l = padded(triangle, [{ id: "p", kind: "pointer", at: "a", label: "cur" }], [{ id: "p", at: "c" }], [{ id: "b", gone: true }]);
  ok(l);
  const scenes = allScenes(l);
  assert.ok(scenes[2].nodes.some((n) => n.kind === "pointer" && n.at === "c"));
  assert.deepEqual(scenes[3].nodes.filter((n) => n.kind === "edge").map((n) => n.id), ["e3"], "e1 and e2 went with b");
  ok(padded([cell("c0", 1, 0, 0), cell("c1", 2, 0, 1)], [{ id: "p", kind: "pointer", at: "c0", label: "i" }], [{ id: "p", at: "c1" }]));
});

test("canvas: a lesson needs a picture", () => {
  has(padded([node("a", "A", 10, 50)]), /needs a picture/);
  has(padded([{ id: "t", kind: "text", text: "just words" }]), /needs a picture/);
});

test("canvas layout: corners, grids, segments and edge ends", () => {
  const tl = pointAt(0, 0);
  const br = pointAt(100, 100);
  assert.equal(tl.x, CANVAS.left + CANVAS.inset);
  assert.equal(br.y, CANVAS.top + CANVAS.height - CANVAS.inset);
  assert.equal(gridOf([]), null);
  const g = gridOf([{ row: 0, col: 0 }, { row: 2, col: 4 }])!;
  assert.deepEqual([g.cols, g.rows], [5, 3]);
  assert.ok(g.size <= CANVAS.cellMax);
  assert.ok(g.left >= CANVAS.left && g.left + g.cols * g.size <= CANVAS.left + CANVAS.width + 0.001, "the table is inside the canvas");
  const wide = gridOf([{ row: 0, col: 11 }, { row: 8, col: 0 }])!;
  assert.ok(wide.left + wide.cols * wide.size <= CANVAS.left + CANVAS.width + 0.001 && wide.top + wide.rows * wide.size <= CANVAS.top + CANVAS.height + 0.001, "the biggest table still fits");
  const c = cellCentre(g, 1, 2);
  assert.equal(c.x, g.left + 2.5 * g.size);
  const near = nearOnSegment({ x: 5, y: 3 }, { x: 0, y: 0 }, { x: 10, y: 0 });
  assert.deepEqual(near, { dist: 3, t: 0.5 });
  assert.equal(nearOnSegment({ x: -4, y: 0 }, { x: 0, y: 0 }, { x: 10, y: 0 }).t, 0);
  const e = edgeEnds({ x: 0, y: 0 }, 32, { x: 200, y: 0 }, 32);
  assert.ok(e.from.x > 32 && e.to.x < 200 - 32 && e.from.y === 0, "the line stops at the border of each node");
  assert.ok(nodeRadius("diamond") > nodeRadius("circle") && nodeRadius("square") < nodeRadius("circle"));
});

test("canvas preview: the card shows the busiest scene with its nodes, edges and tones", () => {
  const kruskal = authoringExamples().find((l) => l.id === "kruskal-spanning-tree")!;
  const p = previewOf(kruskal);
  assert.equal(p.kind, "canvas");
  if (p.kind !== "canvas") return;
  assert.equal(p.nodes.length, 4);
  assert.equal(p.edges.length, 5);
  assert.ok(p.nodes.every((n) => n.tone === "good"), "the last scene with all four nodes is the busiest, so it shows them as they ended");
  for (const n of p.nodes) assert.ok(n.x - n.r >= p.view.x && n.x + n.r <= p.view.x + p.view.w && n.y - n.r >= p.view.y && n.y + n.r <= p.view.y + p.view.h, "every node is inside the view");

  const table = previewOf(padded([cell("a", 1, 0, 0), cell("b", 2, 0, 1), cell("c", 3, 1, 0)]));
  assert.equal(table.kind, "canvas");
  assert.equal(table.kind === "canvas" && table.cells.length, 3);
  const free = previewOf(padded([shape("r", "rect", 50, 50, { w: 40, h: 30, text: "heap" }), shape("l", "label", 20, 20, { text: "note" })]));
  assert.equal(free.kind, "canvas");
});

test("canvas: the hand-drawn pieces validate and a mix of shapes with a table is allowed", () => {
  ok(padded([shape("r", "rect", 30, 50, { w: 30, h: 40, text: "stack" }), shape("e", "ellipse", 70, 50, { w: 30, h: 40 }), shape("a", "arrow", 45, 50, { x2: 58, y2: 50, text: "ref" }), shape("t", "label", 50, 10, { text: "Heap", tone: "accent" })]));
  ok(padded([cell("c0", 1, 0, 0), cell("c1", 2, 0, 1), shape("n", "label", 50, 92, { text: "a note" })]));
});
