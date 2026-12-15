import { test } from "node:test";
import assert from "node:assert/strict";
import { sceneSummary, workspaceView, type SceneElement } from "../../lib/interviewScene";

let seq = 0;
const id = () => `e${++seq}`;
const box = (label: string | null, type = "rectangle"): { shape: SceneElement; text?: SceneElement } => {
  const shape: SceneElement = { id: id(), type };
  if (label === null) return { shape };
  const text: SceneElement = { id: id(), type: "text", text: label, containerId: shape.id };
  return { shape, text };
};
const arrow = (from: SceneElement | null, to: SceneElement | null, label?: string): SceneElement[] => {
  const a: SceneElement = {
    id: id(),
    type: "arrow",
    ...(from ? { startBinding: { elementId: from.id } } : {}),
    ...(to ? { endBinding: { elementId: to.id } } : {}),
  };
  return label ? [a, { id: id(), type: "text", text: label, containerId: a.id }] : [a];
};
const scene = (...parts: (SceneElement | SceneElement[] | undefined)[]) => JSON.stringify({ elements: parts.flat().filter(Boolean) });

test("a diagram becomes its boxes and the arrows between them, in words", () => {
  const client = box("Client");
  const api = box("API gateway");
  const db = box("Postgres", "ellipse");
  const text = sceneSummary(scene(client.shape, client.text, api.shape, api.text, db.shape, db.text, arrow(client.shape, api.shape), arrow(api.shape, db.shape, "reads")));
  assert.match(text, /3 boxes/);
  assert.match(text, /Client; API gateway; Postgres/);
  assert.match(text, /Client → API gateway/);
  assert.match(text, /API gateway → Postgres \(reads\)/);
});

test("loose text is listed as notes on the board, and unlabelled shapes and loose arrows are counted", () => {
  const a = box("Cache");
  const b = box(null);
  const text = sceneSummary(scene(a.shape, a.text, b.shape, { id: id(), type: "text", text: "100M reads / day" }, arrow(a.shape, null), arrow(null, null)));
  assert.match(text, /Cache/);
  assert.match(text, /1 unlabelled/);
  assert.match(text, /100M reads \/ day/);
  assert.match(text, /2 arrows? (not|without)/i);
});

test("deleted elements are ignored, and an empty board says so", () => {
  const a = box("Gone");
  a.shape.isDeleted = true;
  assert.equal(sceneSummary(scene(a.shape, a.text)).includes("Gone"), false);
  assert.equal(sceneSummary(scene()), "The board is empty.");
  assert.equal(sceneSummary(""), "The board is empty.");
  assert.equal(sceneSummary("not json"), "The board is empty.");
  assert.equal(sceneSummary(JSON.stringify({ elements: "nope" })), "The board is empty.");
});

test("a huge or hostile diagram stays short and is cut with a note", () => {
  const parts: SceneElement[] = [];
  const shapes = Array.from({ length: 200 }, (_, i) => box(`Service ${i} ${"x".repeat(200)}`));
  for (const s of shapes) parts.push(s.shape, s.text!);
  for (let i = 0; i + 1 < shapes.length; i++) parts.push(...arrow(shapes[i].shape, shapes[i + 1].shape));
  const text = sceneSummary(scene(parts));
  assert.ok(text.length < 6000, String(text.length));
  assert.match(text, /more/);
  assert.doesNotMatch(text, /x{80}/, "a long label is cut");
});

test("the interviewer sees the notes and the diagram for a whiteboard, the text for a sketch, the code for code", () => {
  const a = box("Queue");
  const json = scene(a.shape, a.text);
  const canvas = workspaceView({ kind: "canvas", content: json, text: "Assume 10k writes per second" });
  assert.match(canvas, /Notes:\s*Assume 10k writes per second/);
  assert.match(canvas, /Diagram[\s\S]*Queue/);
  assert.equal(workspaceView({ kind: "canvas", content: "", text: "" }), "");
  assert.equal(workspaceView({ kind: "canvas", content: scene(), text: "" }), "", "an empty board and no notes: nothing to show");
  assert.equal(workspaceView({ kind: "text", content: "classDiagram\n  A <|-- B" }), "classDiagram\n  A <|-- B");
  assert.equal(workspaceView({ kind: "code", content: "int a;" }), "int a;");
  assert.equal(workspaceView({ kind: "none", content: "" }), "");
});
