// Connectors: a line between two boxes of a slide, drawn from where the boxes really are. A model that writes the coordinates of an
// arrow by hand gets them a few pixels wrong now and then, and the arrow hangs in the middle of the picture. So it does not write them:
// it names the two boxes (`data-from`, `data-to`) and the player works the path out from the boxes' measured places
// (components/lesson/video/connectSlide.ts). This file is the geometry, with no page in it. Pure.

export type Pt = { x: number; y: number };
export type Rect = { x: number; y: number; w: number; h: number };
export type Route = "straight" | "curve" | "elbow";
export const ROUTES: readonly Route[] = ["straight", "curve", "elbow"];
/** The points of a connector: its two ends, and for a curve or an elbow the points between. */
export type Connector = { route: Route; pts: Pt[]; mid: Pt };

const mid = (a: Pt, b: Pt): Pt => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
export const centreOf = (r: Rect): Pt => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

/** The point where a line from the middle of `r` towards `toward` leaves the rectangle, pushed `gap` further out along that line. */
export function leave(r: Rect, toward: Pt, gap: number): Pt {
  const c = centreOf(r);
  const dx = toward.x - c.x;
  const dy = toward.y - c.y;
  if (dx === 0 && dy === 0) return c;
  const s = Math.min(dx === 0 ? Infinity : r.w / 2 / Math.abs(dx), dy === 0 ? Infinity : r.h / 2 / Math.abs(dy));
  const len = Math.hypot(dx, dy);
  return { x: c.x + dx * s + (dx / len) * gap, y: c.y + dy * s + (dy / len) * gap };
}

/** Whether two boxes are side by side (true) or one above the other (false): by which gap between them is larger. */
function sideways(a: Rect, b: Rect): boolean {
  const gx = Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w));
  const gy = Math.max(b.y - (a.y + a.h), a.y - (b.y + b.h));
  return gx >= gy;
}

/** The connector from box `a` to box `b`. Straight: end to end through both middles. Curve and elbow leave the facing sides. */
export function connect(a: Rect, b: Rect, route: Route = "straight", gap = 6): Connector | null {
  const ca = centreOf(a);
  const cb = centreOf(b);
  if (Math.abs(ca.x - cb.x) < 0.5 && Math.abs(ca.y - cb.y) < 0.5) return null;
  if (route === "straight") {
    const p = leave(a, cb, gap);
    const q = leave(b, ca, gap);
    return { route, pts: [p, q], mid: mid(p, q) };
  }
  const horizontal = sideways(a, b);
  const sign = horizontal ? Math.sign(cb.x - ca.x) || 1 : Math.sign(cb.y - ca.y) || 1;
  const p: Pt = horizontal ? { x: sign > 0 ? a.x + a.w + gap : a.x - gap, y: ca.y } : { x: ca.x, y: sign > 0 ? a.y + a.h + gap : a.y - gap };
  const q: Pt = horizontal ? { x: sign > 0 ? b.x - gap : b.x + b.w + gap, y: cb.y } : { x: cb.x, y: sign > 0 ? b.y - gap : b.y + b.h + gap };
  if (route === "curve") {
    const k = horizontal ? (q.x - p.x) / 2 : (q.y - p.y) / 2;
    const c1: Pt = horizontal ? { x: p.x + k, y: p.y } : { x: p.x, y: p.y + k };
    const c2: Pt = horizontal ? { x: q.x - k, y: q.y } : { x: q.x, y: q.y - k };
    return { route, pts: [p, c1, c2, q], mid: { x: (p.x + 3 * c1.x + 3 * c2.x + q.x) / 8, y: (p.y + 3 * c1.y + 3 * c2.y + q.y) / 8 } };
  }
  const m1: Pt = horizontal ? { x: (p.x + q.x) / 2, y: p.y } : { x: p.x, y: (p.y + q.y) / 2 };
  const m2: Pt = horizontal ? { x: (p.x + q.x) / 2, y: q.y } : { x: q.x, y: (p.y + q.y) / 2 };
  return { route, pts: [p, m1, m2, q], mid: mid(m1, m2) };
}

const n = (v: number) => +v.toFixed(1);

/** The SVG path of a connector whose points have been mapped into the path's own coordinates. */
export function pathOf(route: Route, pts: Pt[]): string {
  const [p, ...rest] = pts;
  const f = (q: Pt) => `${n(q.x)} ${n(q.y)}`;
  if (route === "curve") return `M ${f(p)} C ${f(rest[0])}, ${f(rest[1])}, ${f(rest[2])}`;
  return `M ${f(p)} ${rest.map((q) => `L ${f(q)}`).join(" ")}`;
}
