import fs from "node:fs";
import path from "node:path";
import type { Lesson } from "../../lib/lesson/types";

export const AUTHORING = path.join(__dirname, "..", "..", "content", "lessons", "AUTHORING.md");

/** The complete examples in AUTHORING.md: the one place a lesson is written out in full. */
export function authoringExamples(): Lesson[] {
  const md = fs.readFileSync(AUTHORING, "utf8");
  return [...md.matchAll(/```json\n([\s\S]*?)```/g)].map((m) => JSON.parse(m[1]) as Lesson);
}

/** A lesson that passes the format and the extra bar for generated lessons: 9 steps and a recap of 3. */
export function goodLesson(id = "tallest-wall"): Lesson {
  const base = authoringExamples()[0];
  const filler = Array.from({ length: 5 }, (_, i) => ({ say: `We keep walking, wall number ${i + 5}.`, ops: [] }));
  return { ...base, id, recap: [...(base.recap ?? []), "Remember the best so far and compare each new wall with it."], steps: [...base.steps, ...filler] };
}
