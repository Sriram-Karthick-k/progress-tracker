// Writing the notes of a lesson with Claude: the prompt, the reading of the answer, the diagram check and the fix-only retry. Pure apart
// from `ask` and `check`, which the caller supplies, so it is tested without Claude. The instructions are the prompt in
// content/prompts/lessons/notes.md and, inside it, the guide content/lessons/AUTHORING-NOTES.md.
//
// What goes wrong is repaired quietly: a diagram that does not parse is sent back alone (not the whole notes) with the parser's
// message, up to twice; one that still fails is left out, so a page never shows Mermaid source instead of a picture.

import { spawn } from "node:child_process";
import path from "node:path";
import { NOTES_MAX_CHARS, NOTES_MIN_CHARS } from "./lessonNotes";
import { renderPrompt } from "../claude/promptFile";
import { bullets } from "../claude/promptTemplate";
import type { AnyLesson as Lesson } from "./types";

export const MAX_FIX_ROUNDS = 2;

export type Diagram = { index: number; start: number; end: number; source: string; heading: string };
export type NotesResult = { ok: true; markdown: string; diagrams: number; dropped: number; unchecked: boolean } | { ok: false; error: string };
export type NotesDeps = {
  ask: (prompt: string) => Promise<string>;
  /** null for a diagram that parses, the parser's message for one that does not. */
  check: (sources: string[]) => Promise<(string | null)[]>;
  onStep?: (label: string) => void;
};

/* ------------------------------------------- prompts ------------------------------------------- */

const values = { title: "", summary: "", chips: "", recap: "", steps: "", guide: "", fix: "", failing: "", again: "" };

export function notesPrompt(lesson: Lesson, guide: string, again = ""): string {
  return renderPrompt("lessons/notes", {
    ...values,
    title: lesson.title,
    summary: lesson.summary,
    chips: (lesson.chips ?? []).join(", "),
    recap: bullets(lesson.recap ?? []) || "(none)",
    steps: lesson.steps.map((s, i) => `${i + 1}. ${s.say}`).join("\n"),
    guide: guide.split(/^<!--\s*humans\s*-->/m)[0].trim(),
    again,
  });
}

export function fixPrompt(lesson: Lesson, failing: { n: number; heading: string; source: string; error: string }[]): string {
  const text = failing.map((f) => `@@ diagram ${f.n}${f.heading ? ` (under "${f.heading}")` : ""}\n${f.source}\nParser: ${f.error}`).join("\n\n");
  return renderPrompt("lessons/notes", { ...values, title: lesson.title, fix: "yes", failing: text });
}

/* ------------------------------------------- reading the answer ------------------------------------------- */

/** The notes as they are kept: no wrapper fence, no title line (the page has the title), no markup that could run. */
export function cleanNotes(reply: string): string {
  let text = reply.replace(/\r\n?/g, "\n").trim();
  const wrapped = text.match(/^(`{3,}|~{3,})(?:markdown|md)?[ \t]*\n([\s\S]*)\n\1[ \t]*$/i);
  if (wrapped) text = wrapped[2].trim();
  text = text.replace(/^#[ \t]+[^\n]*\n+/, ""); // a title line the page already shows
  text = text
    .replace(/<\s*(script|iframe|object|embed|style|link|meta|form)\b[\s\S]*?(<\s*\/\s*\1\s*>|$)/gi, "")
    .replace(/<\s*(script|iframe|object|embed|style|link|meta|form)\b[^>]*>/gi, "")
    .replace(/\s+on[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/javascript:/gi, "");
  return text.trim();
}

/** The ```mermaid fences of the notes, in order (a fence inside another kind of fence is not one). */
export function diagramsOf(markdown: string): Diagram[] {
  const lines = markdown.split("\n");
  const out: Diagram[] = [];
  let heading = "";
  for (let i = 0; i < lines.length; i++) {
    const h = lines[i].match(/^#{2,3}[ \t]+(.*?)\s*$/);
    if (h) heading = h[1];
    const open = lines[i].match(/^(`{3,}|~{3,})([\w-]*)\s*(?:\S.*)?$/);
    if (!open) continue;
    let j = i + 1;
    while (j < lines.length && !new RegExp(`^${open[1][0]}{${open[1].length},}\\s*$`).test(lines[j])) j++;
    if (open[2].toLowerCase() === "mermaid" && j < lines.length) out.push({ index: out.length + 1, start: i, end: j, source: lines.slice(i + 1, j).join("\n"), heading });
    i = j; // the whole fence is skipped, whatever it holds
  }
  return out;
}

/** The notes with diagram `n` (1-based) written as `source`, or taken out when `source` is null. */
export function withDiagram(markdown: string, n: number, source: string | null): string {
  const d = diagramsOf(markdown).find((x) => x.index === n);
  if (!d) return markdown;
  const lines = markdown.split("\n");
  lines.splice(d.start, d.end - d.start + 1, ...(source === null ? [] : ["```mermaid", ...source.trim().split("\n"), "```"]));
  return lines.join("\n").replace(/\n{3,}/g, "\n\n");
}

/** `@@ diagram N` sections of a fix reply: diagram number -> source. A fence the model added anyway is dropped. */
export function parseFixes(reply: string): Map<number, string> {
  const fixes = new Map<number, string>();
  const parts = reply.replace(/\r\n?/g, "\n").split(/^@@[ \t]*diagram[ \t]+(\d+)[^\n]*$/im);
  for (let i = 1; i + 1 < parts.length; i += 2) {
    const source = parts[i + 1]
      .replace(/\n+Parser:[^\n]*\s*$/i, "") // the parser's line, when the model copied it
      .replace(/^\s*(`{3,}|~{3,})(?:mermaid)?[ \t]*\n/i, "")
      .replace(/\n(`{3,}|~{3,})[ \t]*\s*$/, "")
      .trim();
    if (source) fixes.set(Number(parts[i]), source);
  }
  return fixes;
}

/* ------------------------------------------- the check ------------------------------------------- */

/** The real check: the Mermaid parser in a process of its own (scripts/lessons/mermaid-check.mjs). Rejects when it cannot run at all. */
export function checkWithMermaid(sources: string[]): Promise<(string | null)[]> {
  if (!sources.length) return Promise.resolve([]);
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(process.cwd(), "scripts", "lessons", "mermaid-check.mjs")], { stdio: ["pipe", "pipe", "ignore"], windowsHide: true });
    let out = "";
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error("The diagram check took too long."));
    }, 60_000);
    child.stdout.on("data", (d) => (out += d));
    child.on("error", (e) => {
      clearTimeout(timer);
      reject(e);
    });
    child.on("close", () => {
      clearTimeout(timer);
      try {
        const list = JSON.parse(out);
        if (Array.isArray(list) && list.length === sources.length) return resolve(list.map((x) => (x === null ? null : String(x))));
      } catch {
        /* falls through */
      }
      reject(new Error("The diagram check gave no answer."));
    });
    child.stdin.on("error", () => undefined);
    child.stdin.end(JSON.stringify(sources));
  });
}

/* ------------------------------------------- the loop ------------------------------------------- */

const problemOf = (md: string): string | null => {
  if (md.length < NOTES_MIN_CHARS) return `they are only ${md.length} characters long; write the complete notes the guide describes (at least ${NOTES_MIN_CHARS} characters)`;
  if (!diagramsOf(md).length) return "they have no diagram; the guide asks for a mindmap, a flowchart of the big picture and a sequence diagram at least, each in a mermaid code fence";
  return null;
};

export async function makeNotes(o: { lesson: Lesson; guide: string } & NotesDeps): Promise<NotesResult> {
  const { lesson, guide, ask, check } = o;
  const step = o.onStep ?? (() => undefined);

  step("Claude is writing the notes");
  let md = cleanNotes(await ask(notesPrompt(lesson, guide)));
  const first = problemOf(md);
  if (first) {
    step("Asking again: the notes were not complete");
    const again = cleanNotes(await ask(notesPrompt(lesson, guide, first)));
    // the second answer is used when it is better than the first
    if (!problemOf(again) || again.length > md.length) md = again;
  }
  if (md.length < NOTES_MIN_CHARS) return { ok: false, error: "Claude's notes came back too short. Try again." };
  if (md.length > NOTES_MAX_CHARS) return { ok: false, error: "Claude's notes came back far too long. Try again." };

  let unchecked = false;
  let dropped = 0;
  step("Checking the diagrams");
  let diagrams = diagramsOf(md);
  let errors: (string | null)[] = [];
  try {
    errors = await check(diagrams.map((d) => d.source));
  } catch {
    unchecked = true; // the check could not run: the notes are kept as they are
  }
  for (let round = 1; !unchecked && round <= MAX_FIX_ROUNDS; round++) {
    const failing = diagrams.flatMap((d, i) => (errors[i] ? [{ n: d.index, heading: d.heading, source: d.source, error: errors[i]! }] : []));
    if (!failing.length) break;
    step(`Fixing ${failing.length} diagram${failing.length === 1 ? "" : "s"} that did not parse`);
    let fixes = new Map<number, string>();
    try {
      fixes = parseFixes(await ask(fixPrompt(lesson, failing)));
    } catch {
      break; // no answer: what is left is dealt with below
    }
    for (const f of failing) if (fixes.has(f.n)) md = withDiagram(md, f.n, fixes.get(f.n)!);
    diagrams = diagramsOf(md);
    try {
      errors = await check(diagrams.map((d) => d.source));
    } catch {
      unchecked = true;
    }
  }
  if (!unchecked) {
    // a diagram that still does not parse is left out; going from the last to the first keeps the numbers valid
    for (let i = diagrams.length - 1; i >= 0; i--) {
      if (errors[i]) {
        md = withDiagram(md, diagrams[i].index, null);
        dropped++;
      }
    }
    if (dropped) step(`Left out ${dropped} diagram${dropped === 1 ? "" : "s"} that could not be fixed`);
  }
  return { ok: true, markdown: md.trim() + "\n", diagrams: diagramsOf(md).length, dropped, unchecked };
}
