// What a lesson's card shows as its picture: the lesson's own busiest scene (the one with the most boxes or components,
// the latest on a tie), as plain shapes in the video's 1280 by 720 space. Pure, so a card is drawn from the same data as the
// video and the same function is tested without a browser.

import { canvasWeight, cellCentre, centreOfNode, gridOf, nodeRadius, pointAt, sizeOf } from "./canvas";
import { GRID, centreOf } from "./diagram";
import { allScenes, boxesOf, cellsOf, componentsOf, edgesOf, linksOf, nodesOf, shapesOf } from "./scene";
import type { Icon, Lesson, NodeShape, SlideLesson, Tone } from "./types";

export type PreviewBox = { h: number; tone: Tone };
export type PreviewPart = { x: number; y: number; tone: Tone; count: number; icon: Icon };
export type PreviewLink = { x1: number; y1: number; x2: number; y2: number; dashed: boolean; tone: Tone };
/** What the canvas of a scene looks like on a card: everything in the video's 1280 by 720 space. */
export type PreviewCanvas = {
  view: { x: number; y: number; w: number; h: number };
  nodes: { x: number; y: number; r: number; shape: NodeShape; tone: Tone; label: string }[];
  edges: { x1: number; y1: number; x2: number; y2: number; dashed: boolean; tone: Tone }[];
  cells: { x: number; y: number; size: number; tone: Tone; text: string }[];
  shapes: { shape: "rect" | "ellipse" | "line" | "arrow" | "label"; x: number; y: number; w: number; h: number; x2: number; y2: number; tone: Tone; text: string }[];
};

export type Preview =
  | { kind: "bars"; bars: PreviewBox[] }
  | { kind: "diagram"; view: { x: number; y: number; w: number; h: number }; parts: PreviewPart[]; links: PreviewLink[] }
  | ({ kind: "canvas" } & PreviewCanvas)
  | { kind: "slide"; index: number }
  | { kind: "none" };

const isSlideLesson = (l: Pick<Lesson, "steps"> | SlideLesson): l is SlideLesson => (l as { version?: number }).version === 2;

export function previewOf(lesson: Pick<Lesson, "steps"> | SlideLesson): Preview {
  // a slide lesson shows its fullest slide: the one with the most in it is the one worth seeing on a card
  if (isSlideLesson(lesson)) {
    let best = 0;
    lesson.steps.forEach((s, i) => s.slide.length > lesson.steps[best].slide.length && (best = i));
    return { kind: "slide", index: best };
  }
  const scenes = allScenes(lesson);
  let best = 0;
  let at = -1;
  scenes.forEach((s, i) => {
    const n = boxesOf(s).length + componentsOf(s).length + canvasWeight(s.nodes);
    if (n > 0 && n >= best) {
      best = n;
      at = i;
    }
  });
  if (at < 0) return { kind: "none" };
  const scene = scenes[at];

  if (boxesOf(scene).length === 0 && componentsOf(scene).length === 0) {
    const nodes = nodesOf(scene).map((n) => ({ ...centreOfNode(n), r: nodeRadius(n.shape), shape: n.shape ?? ("circle" as NodeShape), tone: n.tone ?? ("neutral" as Tone), label: n.label, id: n.id }));
    const where = new Map(nodes.map((n) => [n.id, n]));
    const edges = edgesOf(scene).flatMap((e) => {
      const a = where.get(e.from);
      const b = where.get(e.to);
      return a && b ? [{ x1: a.x, y1: a.y, x2: b.x, y2: b.y, dashed: e.dashed === true, tone: e.tone ?? ("neutral" as Tone) }] : [];
    });
    const grid = gridOf(cellsOf(scene));
    const cells = grid ? cellsOf(scene).map((c) => ({ ...cellCentre(grid, c.row, c.col), size: grid.size - 6, tone: c.tone ?? ("neutral" as Tone), text: c.text })) : [];
    const shapes = shapesOf(scene).map((s) => {
      const a = pointAt(s.x, s.y);
      const b = pointAt(s.x2 ?? s.x, s.y2 ?? s.y);
      const size = sizeOf(s.w ?? 0, s.h ?? 0);
      return { shape: s.shape, x: a.x, y: a.y, w: size.w, h: size.h, x2: b.x, y2: b.y, tone: s.tone ?? ("neutral" as Tone), text: s.text ?? "" };
    });
    // the view holds everything drawn, with a little room round it
    const xs: number[] = [];
    const ys: number[] = [];
    for (const n of nodes) xs.push(n.x - n.r, n.x + n.r), ys.push(n.y - n.r, n.y + n.r);
    for (const c of cells) xs.push(c.x - c.size / 2, c.x + c.size / 2), ys.push(c.y - c.size / 2, c.y + c.size / 2);
    for (const s of shapes) {
      if (s.shape === "rect" || s.shape === "ellipse") xs.push(s.x - s.w / 2, s.x + s.w / 2), ys.push(s.y - s.h / 2, s.y + s.h / 2);
      else if (s.shape === "line" || s.shape === "arrow") xs.push(s.x, s.x2), ys.push(s.y, s.y2);
    }
    const pad = 40;
    const minX = Math.min(...xs) - pad;
    const maxX = Math.max(...xs) + pad;
    const minY = Math.min(...ys) - pad;
    const maxY = Math.max(...ys) + pad;
    const bare = nodes.map(({ id: _id, ...n }) => (void _id, n));
    return { kind: "canvas", view: Number.isFinite(minX) ? { x: minX, y: minY, w: maxX - minX, h: maxY - minY } : { x: 0, y: 0, w: 1280, h: 720 }, nodes: bare, edges, cells, shapes };
  }

  const boxes = boxesOf(scene);
  if (boxes.length > 0) {
    const max = Math.max(1, ...boxes.map((b) => b.value));
    return { kind: "bars", bars: boxes.map((b) => ({ h: Math.max(0.04, b.value / max), tone: b.tone ?? "neutral" })) };
  }

  const comps = componentsOf(scene);
  const parts = comps.map((c) => ({ ...centreOf(c.col, c.row), tone: c.tone ?? ("neutral" as Tone), count: c.count ?? 1, icon: c.icon, id: c.id }));
  const where = new Map(parts.map((p) => [p.id, p]));
  const links: PreviewLink[] = [];
  for (const l of linksOf(scene)) {
    const a = where.get(l.from);
    const b = where.get(l.to);
    if (a && b) links.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y, dashed: l.dashed === true, tone: l.tone ?? "neutral" });
  }
  const pad = 34;
  const minX = Math.min(...parts.map((p) => p.x)) - GRID.cardW / 2 - pad;
  const maxX = Math.max(...parts.map((p) => p.x)) + GRID.cardW / 2 + pad;
  const minY = Math.min(...parts.map((p) => p.y)) - GRID.cardH / 2 - pad;
  const maxY = Math.max(...parts.map((p) => p.y)) + GRID.cardH / 2 + pad;
  return { kind: "diagram", view: { x: minX, y: minY, w: maxX - minX, h: maxY - minY }, parts: parts.map(({ id: _id, ...p }) => (void _id, p)), links };
}
