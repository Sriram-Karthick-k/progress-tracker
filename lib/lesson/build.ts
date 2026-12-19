// Helpers for the scripts that write lessons (scripts/lessons/*.ts). A lesson about an algorithm is best produced by
// running the algorithm and printing what it does, so every number on screen is one the code computed.
//
//   const b = new LessonBuilder({ id: "my-lesson", title: "…", summary: "…" });
//   b.step("Said aloud.", box("b0", 4), pointer("p", "b0", "I"), chip("n", "n", 1));
//   const lesson = b.build();   // checked with validateLesson; throws with the list of problems

import { validateLesson } from "./validate";
import type { Icon, Lesson, Op, Tone } from "./types";

type Extra = { tone?: Tone };

export const box = (id: string, value: number, p: { label?: string; caption?: string } & Extra = {}): Op => ({ id, kind: "box", value, ...p });
export const pointer = (id: string, at: string, label: string, p: Extra = {}): Op => ({ id, kind: "pointer", at, label, ...p });
export const band = (id: string, from: string, to: string, level: number, p: { label?: string } & Extra = {}): Op => ({ id, kind: "band", from, to, level, ...p });
export const text = (id: string, t: string, p: Extra = {}): Op => ({ id, kind: "text", text: t, ...p });
export const chip = (id: string, label: string, value: string | number, p: Extra = {}): Op => ({ id, kind: "chip", label, value: String(value), ...p });
/** A part of a system on the grid: `col` 0 to 6, `row` 0 to 3 (halves allowed). */
export const component = (id: string, label: string, icon: Icon, col: number, row: number, p: { sub?: string; count?: number } & Extra = {}): Op => ({ id, kind: "component", label, icon, col, row, ...p });
export const link = (id: string, from: string, to: string, p: { label?: string; dashed?: boolean; arrows?: "to" | "both" | "none" } & Extra = {}): Op => ({ id, kind: "link", from, to, ...p });
export const packet = (id: string, at: string, label: string, p: Extra = {}): Op => ({ id, kind: "packet", at, label, ...p });
/** A vertex on the canvas; `x` and `y` are percentages (0 to 100) of its width and height. */
export const node = (id: string, label: string | number, x: number, y: number, p: { shape?: "circle" | "square" | "diamond"; sub?: string } & Extra = {}): Op => ({ id, kind: "node", label: String(label), x, y, ...p });
export const edge = (id: string, from: string, to: string, p: { label?: string | number; arrows?: "to" | "both" | "none"; dashed?: boolean } & Extra = {}): Op => ({ id, kind: "edge", from, to, ...p, ...(p.label !== undefined ? { label: String(p.label) } : {}) });
/** One cell of a table at `row`, `col`. */
export const cell = (id: string, t: string | number, row: number, col: number, p: Extra = {}): Op => ({ id, kind: "cell", text: String(t), row, col, ...p });
/** A free drawing: see `ShapeNode` in types.ts. */
export const shape = (id: string, kind: "rect" | "ellipse" | "line" | "arrow" | "label", x: number, y: number, p: { w?: number; h?: number; x2?: number; y2?: number; text?: string; dashed?: boolean } & Extra = {}): Op => ({ id, kind: "shape", shape: kind, x, y, ...p });
/** Change props of a node that exists (no kind needed). */
export const set = (id: string, props: Record<string, unknown>): Op => ({ id, ...props });
export const gone = (id: string): Op => ({ id, gone: true });

export class LessonBuilder {
  private steps: Lesson["steps"] = [];
  constructor(private meta: Pick<Lesson, "id" | "title" | "summary" | "chips" | "recap">) {}

  step(say: string, ...ops: Op[]) {
    this.steps.push({ say, ops });
    return this;
  }

  build(): Lesson {
    const lesson: Lesson = { version: 1, ...this.meta, steps: this.steps };
    const check = validateLesson(lesson);
    if (!check.ok) throw new Error(`Lesson "${this.meta.id}" is not valid:\n- ${check.errors.join("\n- ")}`);
    return lesson;
  }
}
