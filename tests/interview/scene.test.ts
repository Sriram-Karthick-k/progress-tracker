import { test } from "node:test";
import assert from "node:assert/strict";
import { sceneSummary, workspaceView, type SceneElement } from "../../lib/interview/interviewScene";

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

// ---- a drawing with real positions, the way Excalidraw saves it
const placed = (label: string | null, x: number, y: number, w = 120, h = 60, type = "rectangle"): SceneElement[] => {
  const shape: SceneElement = { id: id(), type, x, y, width: w, height: h };
  return label === null ? [shape] : [shape, { id: id(), type: "text", text: label, containerId: shape.id, x: x + 10, y: y + 20, width: w - 20, height: 20 }];
};
/** An arrow from a point to a point, not attached to anything (the user dropped the ends on the boxes by eye). */
const drawn = (x0: number, y0: number, x1: number, y1: number, over: Partial<SceneElement> = {}): SceneElement => ({ id: id(), type: "arrow", x: x0, y: y0, width: Math.abs(x1 - x0), height: Math.abs(y1 - y0), points: [[0, 0], [x1 - x0, y1 - y0]], ...over });

test("the layout is written as rows from top to bottom, boxes left to right", () => {
  const text = sceneSummary(scene(placed("Client", 0, 0), placed("CDN", 300, 5), placed("Gateway", 150, 200), placed("Orders", 0, 400), placed("Payments", 300, 410)));
  assert.match(text, /Row 1: Client · CDN/);
  assert.match(text, /Row 2: Gateway/);
  assert.match(text, /Row 3: Orders · Payments/);
});

test("an arrow that was never attached still connects the boxes its ends lie on, with its direction", () => {
  const a = placed("Orders", 0, 0);
  const b = placed("Kafka", 400, 0);
  const c = placed("Billing", 800, 0);
  const text = sceneSummary(scene(a, b, c, drawn(120, 30, 400, 30), drawn(520, 30, 800, 30, { startArrowhead: "arrow" }), drawn(0, 90, 0, 90)));
  assert.match(text, /Orders → Kafka/);
  assert.match(text, /Kafka ↔ Billing/);
});

test("a plain line between two boxes is a connection without a direction, and a dashed arrow says so", () => {
  const a = placed("Web", 0, 0);
  const b = placed("API", 400, 0);
  const c = placed("Queue", 800, 0);
  const text = sceneSummary(scene(a, b, c, { id: id(), type: "line", x: 120, y: 30, width: 280, height: 0, points: [[0, 0], [280, 0]] }, drawn(520, 30, 800, 30, { strokeStyle: "dashed", endArrowhead: "arrow" })));
  assert.match(text, /Web — API/);
  assert.match(text, /API → Queue \(dashed\)/);
});

test("boxes with no arrow are named, so a missing connection is seen, and loose ends are described", () => {
  const api = placed("API", 0, 0);
  const db = placed("Postgres", 400, 0);
  const cache = placed("Redis", 0, 300);
  const text = sceneSummary(scene(api, db, cache, drawn(120, 30, 400, 30), drawn(60, 60, 60, 220)));
  assert.match(text, /Not connected to anything: Redis/);
  assert.match(text, /Loose ends: an arrow from API points at nothing/);
  assert.doesNotMatch(text, /Not connected to anything:.*(API|Postgres)/);
});

test("with no arrows at all the description says so instead of listing every box as alone", () => {
  const text = sceneSummary(scene(placed("A", 0, 0), placed("B", 300, 0)));
  assert.match(text, /No arrows are drawn between the boxes yet/);
  assert.doesNotMatch(text, /Not connected to anything/);
});

test("a box that holds other boxes is a region, and the boxes inside are its members", () => {
  const vpc = placed("Backend VPC", 0, 0, 800, 400);
  const text = sceneSummary(scene(vpc, placed("API", 40, 100), placed("Workers", 300, 100), placed("S3", 900, 100)));
  assert.match(text, /"Backend VPC" holds API; Workers/);
  assert.doesNotMatch(text, /"Backend VPC" holds[^\n]*S3/);
});

test("text typed over a box becomes its name, and text beside a box is listed with that box", () => {
  const raw: SceneElement = { id: id(), type: "text", text: "Order service", x: 30, y: 25, width: 80, height: 20 };
  const api = placed(null, 0, 0);
  const note: SceneElement = { id: id(), type: "text", text: "POST /orders returns 201 and an id", x: 0, y: 90, width: 200, height: 20 };
  const far: SceneElement = { id: id(), type: "text", text: "assume 100M users", x: 900, y: 900, width: 100, height: 20 };
  const text = sceneSummary(scene(api, raw, note, far));
  assert.match(text, /Boxes: Order service/);
  assert.match(text, /next to Order service: "POST \/orders returns 201 and an id"/);
  assert.match(text, /Loose text on the board: "assume 100M users"/);
});

test("hand-drawn strokes are counted and flagged as unreadable", () => {
  const text = sceneSummary(scene(placed("A", 0, 0), { id: id(), type: "freedraw", x: 300, y: 0, width: 50, height: 50, points: [[0, 0], [10, 10]] }, { id: id(), type: "freedraw", x: 400, y: 0, width: 50, height: 50, points: [[0, 0], [10, 10]] }));
  assert.match(text, /2 hand-drawn strokes/);
  assert.match(text, /cannot be read as words/);
});

test("moving a box a little does not change what is said, but moving it to another row does", () => {
  const make = (dy: number) => sceneSummary(scene(placed("A", 0, 0), placed("B", 300, dy), placed("C", 600, 0), placed("D", 300, 400)));
  assert.equal(make(8), make(0));
  assert.notEqual(make(0), make(400));
});
