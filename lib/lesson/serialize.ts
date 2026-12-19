// A lesson as JSON text for a file in content/lessons: one line per operation, so a diff shows which step changed.

import type { Lesson } from "./types";

export function serializeLesson(lesson: Lesson): string {
  const { steps, ...head } = lesson;
  const lines = Object.entries(head).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)}`);
  const body = steps
    .map((s) => {
      const ops = s.ops.map((o) => `        ${JSON.stringify(o)}`).join(",\n");
      return `    {\n      "say": ${JSON.stringify(s.say)},\n      "ops": [${ops ? `\n${ops}\n      ` : ""}]\n    }`;
    })
    .join(",\n");
  return `{\n${lines.join(",\n")},\n  "steps": [\n${body}\n  ]\n}\n`;
}
