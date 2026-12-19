// The look of the lesson video: fixed colours and sizes, not the app's theme, so a video looks the same wherever it plays
// (in the app, on a phone, or rendered to a file). Every colour is rgba() so two of them can be blended frame by frame.

import { interpolateColors } from "remotion";
import type { Tone } from "@/lib/lesson/types";
import { HEIGHT, WIDTH } from "@/lib/lesson/timeline";

export { HEIGHT, WIDTH };

export const FONT = '"Inter Variable", Inter, system-ui, -apple-system, "Segoe UI", sans-serif';
export const MONO = 'ui-monospace, "Cascadia Mono", Consolas, "SF Mono", Menlo, monospace';

const c = (r: number, g: number, b: number, a = 1) => `rgba(${r},${g},${b},${a})`;

export type Look = { fill: string; edge: string; ink: string; glow: string; water: string };

export const PAL: Record<Tone, Look> = {
  neutral: { fill: c(148, 163, 184, 0.26), edge: c(203, 213, 225, 0.42), ink: c(226, 232, 240), glow: c(148, 163, 184, 0.9), water: c(56, 189, 248) },
  accent: { fill: c(99, 102, 241, 0.46), edge: c(129, 140, 248), ink: c(224, 231, 255), glow: c(99, 102, 241), water: c(129, 140, 248) },
  good: { fill: c(16, 185, 129, 0.4), edge: c(52, 211, 153), ink: c(209, 250, 229), glow: c(16, 185, 129), water: c(52, 211, 153) },
  warn: { fill: c(245, 158, 11, 0.4), edge: c(251, 191, 36), ink: c(254, 243, 199), glow: c(245, 158, 11), water: c(251, 191, 36) },
  bad: { fill: c(244, 63, 94, 0.4), edge: c(251, 113, 133), ink: c(255, 228, 230), glow: c(244, 63, 94), water: c(251, 113, 133) },
  dim: { fill: c(100, 116, 139, 0.12), edge: c(148, 163, 184, 0.16), ink: c(148, 163, 184, 0.7), glow: c(148, 163, 184, 0), water: c(148, 163, 184) },
};

/** One part of a tone's look, blended from tone `a` to tone `b` as `t` goes from 0 to 1. */
export function tone(a: Tone, b: Tone, part: keyof Look, t: number): string {
  if (a === b) return PAL[b][part];
  return interpolateColors(Math.min(1, Math.max(0, t)), [0, 1], [PAL[a][part], PAL[b][part]]);
}

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const clamp01 = (t: number) => Math.min(1, Math.max(0, t));

/** Where things stand on the 1280 by 720 picture. */
export const LAYOUT = {
  x0: 90, // left edge of the boxes' area
  width: 1100,
  base: 396, // the floor the boxes stand on
  barsHeight: 255,
  indexY: 404, // the small position under every box
  pointerY: 430,
  textY: 488, // first line of text; the next ones follow 30 px lower
  textGap: 30,
  chipY: 584,
  captionTop: 626,
} as const;

/** Column middle of box `i` out of `n`. */
export const columnX = (i: number, n: number) => LAYOUT.x0 + ((i + 0.5) * LAYOUT.width) / Math.max(1, n);
export const barWidth = (n: number) => Math.min((LAYOUT.width / Math.max(1, n)) * 0.72, 96);
