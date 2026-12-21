// A lesson as JSON text for a file in content/lessons: one line per operation, so a diff shows which step changed.

import { isSlides, type AnyLesson } from "./types";

export function serializeLesson(lesson: AnyLesson): string {
  if (isSlides(lesson)) {
    // a slide is one long string, so each step takes three lines: its words, its cues and its picture
    const { steps, style, defs, assets, ...head } = lesson;
    const top = Object.entries({ ...head, ...(style ? { style } : {}), ...(defs ? { defs } : {}), ...(assets ? { assets } : {}) }).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)}`);
    const body = steps.map((s) => `    {\n      "say": ${JSON.stringify(s.say)},\n${s.cues ? `      "cues": ${JSON.stringify(s.cues)},\n` : ""}      "slide": ${JSON.stringify(s.slide)}\n    }`).join(",\n");
    return `{\n${top.join(",\n")},\n  "steps": [\n${body}\n  ]\n}\n`;
  }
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
