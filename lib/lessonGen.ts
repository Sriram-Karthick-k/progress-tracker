// Writing a lesson with Claude: the prompt, the reading of the answer, and the loop that asks again with the checker's own
// complaints until the lesson passes (or gives up). Pure apart from `ask`, which the caller supplies, so it is tested without
// Claude. The instructions Claude gets are the prompt in content/prompts/lessons/generate-slides.md and, inside it, the design guide
// in content/lessons/AUTHORING-SLIDES.md, so the file the people read and the rules the model follows can never differ.

import { extractJson } from "./claudeAsk";
import { resolveLayouts } from "./lesson/layout";
import { applyPatch, isSlidePatch, isSlideReply, parseSlidePatch, parseSlideReply } from "./lesson/slideReply";
import { loadLabels, renderPrompt } from "./promptFile";
import { bullets, fillPrompt } from "./promptTemplate";
import { validateLesson } from "./lesson/validate";
import type { AnyLesson as Lesson } from "./lesson/types";

export { MAX_REQUEST, MIN_REQUEST } from "./lessonPath";
export const MAX_TRIES = 4;
/** Quality bar for a generated lesson, on top of the format's own checks. */
const MIN_STEPS = 8;
const MIN_STEPS_SLIDES = 5;
const MAX_ID = 56;

export type GenInput = {
  request: string;
  /** Every folder that exists ("DSA", "DSA/Arrays"…). */
  folders: string[];
  /** Where the video goes unless the request names another folder ("" is the top). */
  current: string;
  /** Contents of content/lessons/AUTHORING-SLIDES.md. */
  authoring: string;
};

export type GenResult = { ok: true; lesson: Lesson; folder: string | null; tries: number } | { ok: false; error: string };

export type Answer = { kind: "lesson"; folder: string | null; lesson: unknown } | { kind: "bad"; errors: string[] };

/** The part of AUTHORING.md written for whoever (or whatever) writes a lesson: everything before the `humans` marker. */
export function instructionsFrom(authoring: string): string {
  const i = authoring.indexOf("<!-- humans -->");
  return (i >= 0 ? authoring.slice(0, i) : authoring).trim();
}

export type PatchPlan = { steps: number[]; head: string[] };

const HEAD_PROBLEM = /^(`(?:style|defs|recap|title|summary|chips|id)`|asset ")/;
const MAX_PATCH_STEPS = 8;

/**
 * Which pieces of a lesson the problems are about: the slides they name (`Step 7: …`) and the parts of the whole lesson (`style`, `recap`…).
 * Null when something else is wrong (too few slides, slides that stand still): then the lesson is asked for again whole.
 */
export function planPatch(errors: string[]): PatchPlan | null {
  const steps = new Set<number>();
  const head = new Set<string>();
  for (const e of errors) {
    const step = e.match(/^Step (\d+)\b/);
    if (step) steps.add(+step[1]);
    else {
      const h = e.match(HEAD_PROBLEM);
      if (!h) return null;
      head.add(h[1].replace(/[`" ]/g, ""));
    }
  }
  if (steps.size === 0 && head.size === 0) return null;
  if (steps.size > MAX_PATCH_STEPS) return null;
  return { steps: [...steps].sort((x, y) => x - y), head: [...head] };
}

type Step = { say?: string; cues?: string[]; slide?: string };

/** The lesson as the sections the model wrote, but only the named slides and parts of the whole lesson. */
function piecesOf(lesson: Record<string, unknown>, plan: PatchPlan): string {
  const steps = (lesson.steps as Step[]) ?? [];
  const out: string[] = [];
  for (const n of plan.steps) {
    const st = steps[n - 1];
    if (!st) continue;
    out.push(`@@ step ${n}\n@@ say\n${st.say ?? ""}${st.cues?.length ? `\n@@ cues\n${st.cues.join(" | ")}` : ""}\n@@ slide\n${st.slide ?? ""}`);
  }
  for (const h of plan.head) {
    const v = lesson[h];
    if (h === "recap" || h === "chips") out.push(`@@ ${h}\n${Array.isArray(v) ? v.join(h === "chips" ? " | " : "\n") : ""}`);
    else if (typeof v === "string") out.push(`@@ ${h}\n${v}`);
    else if (h === "asset") for (const [name, svg] of Object.entries((lesson.assets as Record<string, string>) ?? {})) out.push(`@@ asset ${name}\n${svg}`);
  }
  return out.join("\n");
}

/** What the model needs to see of the rest of the lesson to fix a part of it: its words, and the CSS and symbols its slides share. */
function outlineOf(lesson: Record<string, unknown>, plan: PatchPlan): string {
  const steps = (lesson.steps as Step[]) ?? [];
  const lines = [`Title: ${String(lesson.title ?? "")}`, ...steps.map((st, i) => `${i + 1}.${plan.steps.includes(i + 1) ? " (to fix)" : ""} ${st.say ?? ""}`)];
  if (typeof lesson.style === "string" && lesson.style) lines.push("", "The CSS shared by every slide (@@ style):", lesson.style);
  if (typeof lesson.defs === "string" && lesson.defs) lines.push("", "The SVG shared by every slide (@@ defs):", lesson.defs);
  const own = Object.keys((lesson.assets as Record<string, string>) ?? {});
  if (own.length) lines.push("", `The lesson's own assets (@@ asset): ${own.join(", ")}`);
  return lines.join("\n");
}

export type Retry = { errors: string[]; previous: string; /** Only these pieces were wrong: ask for them alone. */ plan?: PatchPlan | null; lesson?: Record<string, unknown> | null };

export function buildPrompt(input: GenInput, retry?: Retry): string {
  const patch = retry?.plan && retry.lesson ? retry : null;
  return renderPrompt("lessons/generate-slides", {
    request: input.request.trim(),
    folders: input.folders.join(", "),
    current: input.current,
    stepsFrom: MIN_STEPS + 2,
    format: instructionsFrom(input.authoring),
    retry: retry ? "yes" : "",
    patch: patch ? "yes" : "",
    full: retry && !patch ? "yes" : "",
    errors: bullets(retry?.errors, 15),
    outline: patch ? outlineOf(patch.lesson!, patch.plan!) : "",
    failing: patch ? piecesOf(patch.lesson!, patch.plan!) : "",
    previous: retry && !patch ? (retry.previous.length > 60_000 ? `${retry.previous.slice(0, 60_000)}…` : retry.previous) : "",
  });
}

/** Reads what Claude said: a lesson (with the folder it names, if any), or why it is not usable. A refusal is not an answer: it is sent back. */
export function readAnswer(text: string): Answer {
  const F = loadLabels("lessons/feedback");
  // a slide lesson comes as sections (lib/lesson/slideReply.ts), not as JSON
  if (isSlideReply(text)) {
    const r = parseSlideReply(text);
    return r.ok ? { kind: "lesson", folder: r.folder, lesson: r.lesson } : { kind: "bad", errors: r.errors };
  }
  let raw: unknown;
  try {
    raw = extractJson(text);
  } catch {
    return { kind: "bad", errors: [F.notJson] };
  }
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return { kind: "bad", errors: [F.notObject] };
  const o = raw as Record<string, unknown>;
  if (typeof o.cannot === "string" && o.cannot.trim()) {
    return { kind: "bad", errors: [fillPrompt(F.refused, { said: o.cannot.trim().slice(0, 200) })] };
  }
  if (typeof o.lesson === "object" && o.lesson !== null) return { kind: "lesson", folder: typeof o.folder === "string" && o.folder.trim() ? o.folder.trim() : null, lesson: o.lesson };
  if (o.version !== undefined && Array.isArray(o.steps)) return { kind: "lesson", folder: null, lesson: o }; // the lesson without its wrapper
  return { kind: "bad", errors: [F.noLesson] };
}

/** What a generated lesson must have on top of the format's own rules. */
export function extraProblems(lesson: Lesson): string[] {
  const F = loadLabels("lessons/feedback");
  const out: string[] = [];
  // a slide lesson is made usable instead (a recap is written from its slides if it has none): only a lesson too short to teach anything is sent back
  if (lesson.version === 2) return lesson.steps.length < MIN_STEPS_SLIDES ? [fillPrompt(F.fewSteps, { steps: lesson.steps.length, min: MIN_STEPS_SLIDES })] : [];
  if (!lesson.recap || lesson.recap.length < 3) out.push(F.noRecap);
  if (lesson.steps.length < MIN_STEPS) out.push(fillPrompt(F.fewSteps, { steps: lesson.steps.length, min: MIN_STEPS }));
  if (lesson.id.length > MAX_ID) out.push(fillPrompt(F.longId, { max: MAX_ID }));
  return out;
}

/** A slide lesson without a recap gets one from its own slides: the first sentence of a few of them, from the start to the end. */
export function withRecap(lesson: Lesson): Lesson {
  if (lesson.version !== 2 || (lesson.recap && lesson.recap.length >= 3)) return lesson;
  const n = Math.min(5, lesson.steps.length);
  const points = Array.from({ length: n }, (_, k) => lesson.steps[Math.round((k * (lesson.steps.length - 1)) / Math.max(1, n - 1))].say.split(/(?<=[.!?])\s/)[0].slice(0, 220));
  return { ...lesson, recap: [...new Set(points)] };
}

export type WriteOptions = {
  input: GenInput;
  ask: (prompt: string) => Promise<string>;
  onStep?: (label: string) => void;
  signal?: AbortSignal;
};

/** A reply that names whole slides without numbers is a lesson again, not a fix. */
const hasPlainStep = (text: string) => text.split("\n").some((l) => /^@@[ \t]+step[ \t]*$/.test(l.replace(/\r$/, "")));

/**
 * Asks Claude for the lesson, checks it, and on a rejection asks again with the reasons, up to MAX_TRIES times. When the problems are in
 * some slides, the model is asked for those slides only and they are put into the lesson: a fix is a few hundred tokens, not the whole lesson again.
 */
export async function writeLesson({ input, ask, onStep, signal }: WriteOptions): Promise<GenResult> {
  let retry: Retry | undefined;
  let current: Record<string, unknown> | null = null; // the lesson as the model wrote it, with the fixes put in
  let folder: string | null = null;
  let last = "Claude did not give a usable lesson.";
  for (let attempt = 1; attempt <= MAX_TRIES; attempt++) {
    if (signal?.aborted) return { ok: false, error: "Stopped." };
    const patching = !!(retry?.plan && retry.lesson);
    onStep?.(attempt === 1 ? "Claude is writing the lesson" : patching ? `Claude is fixing ${retry!.plan!.steps.length ? `slide${retry!.plan!.steps.length === 1 ? "" : "s"} ${retry!.plan!.steps.join(", ")}` : "the lesson"} (try ${attempt} of ${MAX_TRIES})` : `Claude is fixing the lesson (try ${attempt} of ${MAX_TRIES})`);
    let text: string;
    try {
      text = await ask(buildPrompt(input, retry));
    } catch (e) {
      return { ok: false, error: (e as Error).message || last };
    }
    onStep?.("Checking the lesson");
    let answer: Answer;
    if (patching && current && isSlideReply(text) && !hasPlainStep(text)) {
      const p = parseSlidePatch(text);
      const merged = p.ok ? applyPatch(current, p.patch) : null;
      answer = !p.ok ? { kind: "bad", errors: p.errors } : merged && merged.ok ? { kind: "lesson", folder, lesson: merged.lesson } : { kind: "bad", errors: merged && !merged.ok ? merged.errors : ["The fix could not be used."] };
    } else answer = readAnswer(text); // a whole lesson again (or something that is not one) is read as before
    let errors: string[];
    if (answer.kind === "bad") errors = answer.errors;
    else {
      if (!patching) folder = answer.folder;
      current = answer.lesson as Record<string, unknown>;
      const check = validateLesson(answer.lesson);
      errors = check.ok ? extraProblems(check.lesson) : check.errors;
      if (check.ok && errors.length === 0) {
        // the diagrams the lesson asked to have placed are placed now, once, and the lesson is saved with the result
        const placed = await resolveLayouts(withRecap(check.lesson));
        const again = placed.problems.length ? null : validateLesson(placed.lesson);
        if (!placed.problems.length && again?.ok) return { ok: true, lesson: again.lesson, folder, tries: attempt };
        errors = placed.problems.length ? placed.problems : again && !again.ok ? again.errors : ["The placed diagrams did not pass the check."];
      }
    }
    last = `The lesson did not pass its checks after ${attempt} ${attempt === 1 ? "try" : "tries"}: ${errors[0]}`;
    onStep?.(`The check found ${errors.length} problem${errors.length === 1 ? "" : "s"}`);
    // a reply that was not a lesson or a fix at all: the same pieces are asked for again
    const same = answer.kind === "bad" && patching ? retry!.plan : undefined;
    // only a slide lesson (version 2) can be fixed in pieces
    const plan = same ?? (answer.kind === "lesson" && current && current.version === 2 ? planPatch(errors) : null);
    retry = { errors, previous: text.trim(), plan, lesson: current };
  }
  return { ok: false, error: last };
}
