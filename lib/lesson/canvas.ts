// Where things stand on the canvas of the 1280 by 720 picture: the free area for graphs, trees, linked lists, tables and
// hand-drawn shapes. Shared by the validator (does the layout leave room?), the video (where is everything drawn?) and the
// card pictures, so they cannot disagree. Pure.

import type { CellNode, GraphNode, SceneNode } from "./types";

export const CANVAS = {
  left: 90,
  top: 84,
  width: 1100,
  height: 384, // ends above the lines of text under the picture
  /** The room kept free round the edge, so a node at 0 or 100 does not hang over it. */
  inset: 40,
  /** Radius of a node, and the smallest gap two nodes may have between them. */
  nodeR: 32,
  nodeGap: 26,
  /** The biggest a table cell is drawn, and the gap between cells. */
  cellMax: 104,
  cellGap: 6,
} as const;

export type Pt = { x: number; y: number };

/** The point at `x`, `y` percent of the canvas. */
export const pointAt = (x: number, y: number): Pt => ({
  x: CANVAS.left + CANVAS.inset + (x / 100) * (CANVAS.width - 2 * CANVAS.inset),
  y: CANVAS.top + CANVAS.inset + (y / 100) * (CANVAS.height - 2 * CANVAS.inset),
});

/** A size given in percent of the canvas, in pixels. */
export const sizeOf = (w: number, h: number): { w: number; h: number } => ({ w: (w / 100) * CANVAS.width, h: (h / 100) * CANVAS.height });

/** Half the width of a node's body: a diamond is drawn a little larger so its label fits. */
export const nodeRadius = (shape: GraphNode["shape"]): number => (shape === "diamond" ? CANVAS.nodeR + 8 : shape === "square" ? CANVAS.nodeR - 2 : CANVAS.nodeR);

export const centreOfNode = (n: Pick<GraphNode, "x" | "y">): Pt => pointAt(n.x, n.y);

/** The table the cells make: how many columns and rows, how big a cell is, and where its top left corner is. */
export type Grid = { cols: number; rows: number; size: number; left: number; top: number };

export function gridOf(cells: Pick<CellNode, "row" | "col">[]): Grid | null {
  if (cells.length === 0) return null;
  const cols = Math.max(...cells.map((c) => c.col)) + 1;
  const rows = Math.max(...cells.map((c) => c.row)) + 1;
  const size = Math.max(24, Math.min(CANVAS.cellMax, CANVAS.width / cols, CANVAS.height / rows));
  return { cols, rows, size, left: CANVAS.left + (CANVAS.width - cols * size) / 2, top: CANVAS.top + (CANVAS.height - rows * size) / 2 };
}

/** The middle of the cell at `row`, `col` of a grid. */
export const cellCentre = (g: Grid, row: number, col: number): Pt => ({ x: g.left + (col + 0.5) * g.size, y: g.top + (row + 0.5) * g.size });

/** How far the point `p` is from the segment `a`-`b`, and where along it (0 at `a`, 1 at `b`) the nearest point is. */
export function nearOnSegment(p: Pt, a: Pt, b: Pt): { dist: number; t: number } {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  return { dist: Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy)), t };
}

/** Where an edge from the middle of `a` to the middle of `b` starts and ends, so it stops at the border of each node. */
export function edgeEnds(a: Pt, ra: number, b: Pt, rb: number, pad = 5): { from: Pt; to: Pt } {
  const d = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const ux = (b.x - a.x) / d;
  const uy = (b.y - a.y) / d;
  return { from: { x: a.x + ux * (ra + pad), y: a.y + uy * (ra + pad) }, to: { x: b.x - ux * (rb + pad + 3), y: b.y - uy * (rb + pad + 3) } };
}

export const isCanvasKind = (k: SceneNode["kind"]): boolean => k === "node" || k === "edge" || k === "cell" || k === "shape";

/** What counts as "busy" on a canvas scene: the things a reader looks at. */
export const canvasWeight = (nodes: SceneNode[]): number => nodes.filter((n) => n.kind === "node" || n.kind === "cell" || n.kind === "shape").length;
