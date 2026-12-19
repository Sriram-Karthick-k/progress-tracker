// Where the components of a system diagram stand on the 1280 by 720 picture. Shared by the validator (does the layout leave
// room for the links?) and the video (where is everything drawn?), so they cannot disagree. Pure.

import { LIMITS } from "./types";

export const GRID = {
  x0: 90, // left edge of column 0
  width: 1100, // the 7 columns together
  top: 84, // top edge of row 0
  rowH: 100, // distance between rows
  cardW: 144,
  cardH: 84,
  /** A link needs at least this much line between two cards for its arrow to read. */
  minLink: 44,
} as const;

export type Pt = { x: number; y: number };

/** The middle of the card at `col`, `row`. */
export const centreOf = (col: number, row: number): Pt => ({
  x: GRID.x0 + ((col + 0.5) * GRID.width) / LIMITS.grid.cols,
  y: GRID.top + GRID.cardH / 2 + row * GRID.rowH,
});

/** Where a line from the middle of a card towards `to` leaves the card's rectangle (grown by `pad` on every side). */
export function leave(from: Pt, to: Pt, pad = 0): Pt {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (dx === 0 && dy === 0) return from;
  const s = Math.min(dx !== 0 ? (GRID.cardW / 2 + pad) / Math.abs(dx) : Infinity, dy !== 0 ? (GRID.cardH / 2 + pad) / Math.abs(dy) : Infinity);
  return { x: from.x + dx * s, y: from.y + dy * s };
}

/** How much visible line there is between two cards (0 when they touch). */
export function linkLength(a: Pt, b: Pt): number {
  const p = leave(a, b);
  const q = leave(b, a);
  const whole = Math.hypot(b.x - a.x, b.y - a.y);
  return Math.max(0, whole - Math.hypot(p.x - a.x, p.y - a.y) - Math.hypot(q.x - b.x, q.y - b.y));
}

/** Where a packet waits on a card: just above its top edge, side by side with the other packets there (`k` of `of`). */
export function dockOf(c: Pt, k: number, of: number): Pt {
  return { x: c.x + (k - (of - 1) / 2) * 92, y: c.y - GRID.cardH / 2 - 14 };
}

/** The point `d` pixels along a path of points. */
export function along(path: Pt[], d: number): Pt {
  let left = Math.max(0, d);
  for (let i = 0; i + 1 < path.length; i++) {
    const len = Math.hypot(path[i + 1].x - path[i].x, path[i + 1].y - path[i].y);
    if (left <= len || i + 2 === path.length) {
      const t = len === 0 ? 1 : Math.min(1, left / len);
      return { x: path[i].x + (path[i + 1].x - path[i].x) * t, y: path[i].y + (path[i + 1].y - path[i].y) * t };
    }
    left -= len;
  }
  return path[path.length - 1];
}

export const lengthOf = (path: Pt[]): number => path.reduce((sum, p, i) => (i === 0 ? 0 : sum + Math.hypot(p.x - path[i - 1].x, p.y - path[i - 1].y)), 0);
