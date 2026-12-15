// What the interviewer and the rubric see of my workspace, as text. Code and design notes are sent as they are; a
// whiteboard is an Excalidraw scene (JSON), which Claude cannot look at, so it is described in words, and the words are
// worked out from the drawing itself, not only from its labels:
//
//   - the boxes, and the text that sits on them (a label bound to the box, or text typed over it)
//   - the layout, as rows from top to bottom with the boxes left to right in each row
//   - which boxes sit inside another box (a "VPC", a "Backend" region)
//   - the arrows and lines between boxes, with their direction and label; an arrow that was drawn to a box but never
//     attached to it still counts, because its end lies on the box
//   - the boxes that are not connected to anything, and the arrows with a loose end
//   - the text lying next to a box (an API shape, a number), and hand-drawn strokes, which cannot be read as words
//
// No coordinates are written out, only relations, so moving a box a little does not change the description. Pure and client-safe.

import type { Workspace } from "./interviewTypes";

/** The part of an Excalidraw element that matters here. */
export type SceneElement = {
  id: string;
  type: string;
  text?: string;
  containerId?: string | null;
  isDeleted?: boolean;
  startBinding?: { elementId: string } | null;
  endBinding?: { elementId: string } | null;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  /** Arrow, line and freehand points, relative to x and y. */
  points?: readonly (readonly [number, number])[];
  startArrowhead?: string | null;
  endArrowhead?: string | null;
  strokeStyle?: string;
};

const EMPTY = "The board is empty.";
const LABEL_MAX = 40;
const NOTE_MAX = 120;
const SHOW_MAX = 30;
const LAYOUT_MAX = 24;
const VIEW_MAX = 6000;
const ELEMENTS_MAX = 400; // a board with more than this is described by its first elements; the geometry is quadratic
const ENDPOINT_SLACK = 24; // an arrow that ends this close to a box (in board units) is taken to end on it
const NEAR = 60; // text this close to a box is "next to" it
const NOT_SHAPES = new Set(["text", "arrow", "line", "freedraw"]);

const cut = (s: string, max = LABEL_MAX) => {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
};

function elementsOf(json: string): SceneElement[] {
  if (!json.trim()) return [];
  try {
    const raw: unknown = JSON.parse(json);
    const list = typeof raw === "object" && raw !== null ? (raw as { elements?: unknown }).elements : undefined;
    if (!Array.isArray(list)) return [];
    return list.filter((e): e is SceneElement => typeof e === "object" && e !== null && typeof (e as SceneElement).id === "string" && typeof (e as SceneElement).type === "string" && !(e as SceneElement).isDeleted);
  } catch {
    return [];
  }
}

const more = (shown: string[], total: number) => (total > shown.length ? `${shown.join("; ")}; …and ${total - shown.length} more` : shown.join("; "));

// ---- geometry
type Box = { x0: number; y0: number; x1: number; y1: number };
const num = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
function boxOf(e: SceneElement): Box | null {
  if (!num(e.x) || !num(e.y) || !num(e.width) || !num(e.height)) return null;
  return { x0: Math.min(e.x, e.x + e.width), y0: Math.min(e.y, e.y + e.height), x1: Math.max(e.x, e.x + e.width), y1: Math.max(e.y, e.y + e.height) };
}
const area = (b: Box) => Math.max(1, (b.x1 - b.x0) * (b.y1 - b.y0));
const centre = (b: Box): [number, number] => [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
const inside = (outer: Box, inner: Box, slack = 2) => inner.x0 >= outer.x0 - slack && inner.y0 >= outer.y0 - slack && inner.x1 <= outer.x1 + slack && inner.y1 <= outer.y1 + slack;
const holds = (b: Box, [px, py]: [number, number], slack = 0) => px >= b.x0 - slack && px <= b.x1 + slack && py >= b.y0 - slack && py <= b.y1 + slack;
const distance = (b: Box, [px, py]: [number, number]) => Math.hypot(Math.max(b.x0 - px, 0, px - b.x1), Math.max(b.y0 - py, 0, py - b.y1));

/** The two ends of an arrow or line on the board, or null when it has no points to read. */
function ends(e: SceneElement): [[number, number], [number, number]] | null {
  if (!num(e.x) || !num(e.y) || !e.points || e.points.length < 2) return null;
  const a = e.points[0];
  const b = e.points[e.points.length - 1];
  if (!num(a[0]) || !num(a[1]) || !num(b[0]) || !num(b[1])) return null;
  return [[e.x + a[0], e.y + a[1]], [e.x + b[0], e.y + b[1]]];
}

type Node = { el: SceneElement; box: Box | null; label: string | null };

/** The scene as a few lines of text. "The board is empty." when there is nothing on it. */
export function sceneSummary(json: string): string {
  const all = elementsOf(json);
  if (!all.length) return EMPTY;
  const els = all.slice(0, ELEMENTS_MAX);

  const text = els.filter((e) => e.type === "text");
  const nodes: Node[] = els.filter((e) => !NOT_SHAPES.has(e.type)).map((el) => ({ el, box: boxOf(el), label: null }));
  const byId = new Map(nodes.map((n) => [n.el.id, n]));
  const arrows = els.filter((e) => e.type === "arrow");
  const lines = els.filter((e) => e.type === "line");
  const strokes = els.filter((e) => e.type === "freedraw");

  // labels: the text bound to a box, then text typed over a box that has none (the smallest box under its centre)
  const labelOfArrow = new Map<string, string>();
  const free: SceneElement[] = [];
  for (const t of text) {
    const value = t.text?.trim();
    if (!value) continue;
    const host = t.containerId ? byId.get(t.containerId) : undefined;
    if (host) host.label = `${host.label ?? ""} ${value}`.trim();
    else if (t.containerId) labelOfArrow.set(t.containerId, `${labelOfArrow.get(t.containerId) ?? ""} ${value}`.trim());
    else free.push(t);
  }
  const notes: { text: string; at: [number, number] | null }[] = [];
  for (const t of free) {
    const tb = boxOf(t);
    const at = tb ? centre(tb) : null;
    const under = at ? nodes.filter((n) => n.box && holds(n.box, at)).sort((a, b) => area(a.box!) - area(b.box!))[0] : undefined;
    if (under && !under.label) under.label = t.text!.trim();
    else notes.push({ text: t.text!.trim(), at });
  }

  const nameOf = (n: Node) => (n.label ? cut(n.label) : "(unlabelled box)");

  // containment: a box that holds other boxes is a region, and each box has at most one parent (the smallest that holds it)
  const parent = new Map<string, Node>();
  for (const n of nodes) {
    if (!n.box) continue;
    const holders = nodes.filter((o) => o !== n && o.box && area(o.box) > area(n.box!) * 1.2 && inside(o.box, n.box!)).sort((a, b) => area(a.box!) - area(b.box!));
    if (holders[0]) parent.set(n.el.id, holders[0]);
  }
  const regions = nodes.filter((n) => [...parent.values()].includes(n));
  const leaves = nodes.filter((n) => !regions.includes(n));

  // an end of an arrow is on the box it is bound to, or else on the smallest box that holds (or nearly holds) its tip
  const endAt = (binding: { elementId: string } | null | undefined, p: [number, number] | null): Node | "none" | "unknown" => {
    const bound = binding ? byId.get(binding.elementId) : undefined;
    if (bound) return bound;
    if (!p) return binding ? "none" : "unknown";
    const hits = nodes.filter((n) => n.box && holds(n.box, p, ENDPOINT_SLACK)).sort((a, b) => area(a.box!) - area(b.box!));
    return hits[0] ?? "none";
  };

  const touched = new Set<string>();
  const connections: string[] = [];
  const loose: string[] = [];
  let notAttached = 0;
  for (const a of [...arrows, ...lines]) {
    const tips = ends(a);
    const from = endAt(a.startBinding, tips ? tips[0] : null);
    const to = endAt(a.endBinding, tips ? tips[1] : null);
    const isArrow = a.type === "arrow";
    const label = labelOfArrow.get(a.id);
    const dashed = a.strokeStyle === "dashed" ? "dashed" : "";
    const tag = [label ? cut(label) : "", dashed].filter(Boolean).join(", ");
    const known = (x: Node | "none" | "unknown"): x is Node => typeof x !== "string";
    if (known(from) && known(to)) {
      touched.add(from.el.id);
      touched.add(to.el.id);
      const head = (h: string | null | undefined, dflt: boolean) => (h === undefined ? dflt : h !== null);
      const forward = isArrow && head(a.endArrowhead, true);
      const backward = isArrow && head(a.startArrowhead, false);
      const sym = forward && backward ? "↔" : forward ? "→" : backward ? "←" : "—";
      connections.push(`${nameOf(from)} ${sym} ${nameOf(to)}${tag ? ` (${tag})` : ""}`);
    } else if (isArrow) {
      notAttached++;
      if (known(from) !== known(to)) {
        const here = known(from) ? from : (to as Node);
        touched.add(here.el.id);
        loose.push(known(from) ? `an arrow from ${nameOf(here)} points at nothing` : `an arrow into ${nameOf(here)} starts at nothing`);
      } else if (from === "none" || to === "none") loose.push("an arrow floats on the board without touching a box");
    }
  }

  const out = [`Diagram: ${nodes.length} ${nodes.length === 1 ? "box" : "boxes"}, ${arrows.length} ${arrows.length === 1 ? "arrow" : "arrows"}${lines.length ? `, ${lines.length} ${lines.length === 1 ? "line" : "lines"}` : ""}.`];

  const named = nodes.filter((n) => n.label);
  const unlabelled = nodes.length - named.length;
  if (named.length || unlabelled) {
    const shown = named.slice(0, SHOW_MAX).map((n) => cut(n.label!));
    out.push(`Boxes: ${[more(shown, named.length), unlabelled ? `${unlabelled} unlabelled` : ""].filter(Boolean).join("; ")}`);
  }

  // layout: boxes grouped into rows by height, then left to right
  const placed = leaves.filter((n) => n.box);
  if (placed.length >= 3) {
    const heights = placed.map((n) => n.box!.y1 - n.box!.y0).sort((a, b) => a - b);
    const gap = Math.max(40, heights[Math.floor(heights.length / 2)] * 0.6);
    const sorted = [...placed].sort((a, b) => centre(a.box!)[1] - centre(b.box!)[1]);
    const rows: Node[][] = [];
    let rowY = -Infinity;
    for (const n of sorted) {
      const y = centre(n.box!)[1];
      if (!rows.length || y - rowY > gap) rows.push([n]);
      else rows[rows.length - 1].push(n);
      const last = rows[rows.length - 1];
      rowY = last.reduce((s, m) => s + centre(m.box!)[1], 0) / last.length;
    }
    let budget = LAYOUT_MAX;
    const rowLines: string[] = [];
    for (const row of rows) {
      if (budget <= 0) break;
      const names = row.sort((a, b) => centre(a.box!)[0] - centre(b.box!)[0]).slice(0, budget).map(nameOf);
      budget -= names.length;
      rowLines.push(`Row ${rowLines.length + 1}: ${names.join(" · ")}${names.length < row.length ? " …" : ""}`);
    }
    out.push(`Layout, top to bottom (boxes left to right in a row):`, ...rowLines.slice(0, 12));
    if (rows.length > 12 || budget <= 0) out.push("(the rest of the layout is not listed)");
  }

  const inRegion = regions.slice(0, 8).map((r) => {
    const kids = nodes.filter((n) => parent.get(n.el.id) === r && !regions.includes(n)).map(nameOf);
    const subs = nodes.filter((n) => parent.get(n.el.id) === r && regions.includes(n)).map((n) => `${nameOf(n)} (a region)`);
    return `"${nameOf(r)}" holds ${more([...kids, ...subs].slice(0, 12), kids.length + subs.length)}`;
  });
  if (inRegion.length) out.push(`Regions: ${inRegion.join("; ")}`);

  if (connections.length) out.push(`Connections: ${more(connections.slice(0, SHOW_MAX), connections.length)}`);
  if (notAttached) out.push(`${notAttached} ${notAttached === 1 ? "arrow" : "arrows"} not connected to two boxes.`);
  if (loose.length) out.push(`Loose ends: ${more(loose.slice(0, 10), loose.length)}.`);
  // with no arrow at all every box would be listed here; "no arrows" says it better
  if (connections.length || arrows.length) {
    const alone = leaves.filter((n) => !touched.has(n.el.id));
    if (alone.length) out.push(`Not connected to anything: ${more(alone.slice(0, SHOW_MAX).map(nameOf), alone.length)}`);
  } else if (nodes.length > 1) out.push("No arrows are drawn between the boxes yet.");

  // text: next to a box, or loose
  const nextTo: string[] = [];
  const elsewhere: string[] = [];
  for (const n of notes) {
    const nearest = n.at ? nodes.filter((b) => b.box && distance(b.box, n.at!) <= NEAR).sort((a, b) => distance(a.box!, n.at!) - distance(b.box!, n.at!) || area(a.box!) - area(b.box!))[0] : undefined;
    if (nearest) nextTo.push(`next to ${nameOf(nearest)}: "${cut(n.text, NOTE_MAX)}"`);
    else elsewhere.push(`"${cut(n.text, NOTE_MAX)}"`);
  }
  if (nextTo.length) out.push(`Text beside boxes: ${more(nextTo.slice(0, SHOW_MAX), nextTo.length)}`);
  if (elsewhere.length) out.push(`Loose text on the board: ${more(elsewhere.slice(0, SHOW_MAX), elsewhere.length)}`);
  if (strokes.length) out.push(`${strokes.length} hand-drawn ${strokes.length === 1 ? "stroke" : "strokes"} on the board. They cannot be read as words, so ask what they mean.`);
  if (all.length > els.length) out.push(`(${all.length - els.length} more elements are not described.)`);

  const view = out.join("\n");
  return view.length > VIEW_MAX ? `${view.slice(0, view.lastIndexOf("\n", VIEW_MAX))}\n(the rest of the description is cut)` : view;
}

/** What the interviewer is shown for a workspace. Empty when there is nothing to show. */
export function workspaceView(ws: Pick<Workspace, "kind" | "content" | "text">): string {
  if (ws.kind === "none") return "";
  if (ws.kind !== "canvas") return ws.content;
  const notes = (ws.text ?? "").trim();
  const board = sceneSummary(ws.content);
  const parts = [notes ? `Notes:\n${notes}` : "", board === EMPTY ? "" : `Diagram:\n${board}`].filter(Boolean);
  return parts.join("\n\n");
}
