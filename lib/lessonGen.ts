// Writing a lesson with Claude: the prompt, the reading of the answer, and the loop that asks again with the checker's own
// complaints until the lesson passes (or gives up). Pure apart from `ask`, which the caller supplies, so it is tested without
// Claude. The instructions Claude gets are the prompt in content/prompts/lessons/generate.md and, inside it, the authoring rules
// in content/lessons/AUTHORING.md, so the file the people read and the rules the model follows can never differ.

import { extractJson } from "./claudeAsk";
import { loadLabels, renderPrompt } from "./promptFile";
import { bullets, fillPrompt } from "./promptTemplate";
import { validateLesson } from "./lesson/validate";
import type { Lesson } from "./lesson/types";

export { MAX_REQUEST, MIN_REQUEST } from "./lessonPath";
export const MAX_TRIES = 4;
/** Quality bar for a generated lesson, on top of the format's own checks. */
const MIN_STEPS = 8;
const MAX_ID = 56;

export type GenInput = {
  request: string;
  /** Every folder that exists ("DSA", "DSA/Arrays"…). */
  folders: string[];
  /** Where the video goes unless the request names another folder ("" is the top). */
  current: string;
  /** Contents of content/lessons/AUTHORING.md. */
  authoring: string;
};

export type GenResult = { ok: true; lesson: Lesson; folder: string | null; tries: number } | { ok: false; error: string };

export type Answer = { kind: "lesson"; folder: string | null; lesson: unknown } | { kind: "bad"; errors: string[] };

/** The part of AUTHORING.md written for whoever (or whatever) writes a lesson: everything before the `humans` marker. */
export function instructionsFrom(authoring: string): string {
  const i = authoring.indexOf("<!-- humans -->");
  return (i >= 0 ? authoring.slice(0, i) : authoring).trim();
}

export function buildPrompt(input: GenInput, retry?: { errors: string[]; previous: string }): string {
  return renderPrompt("lessons/generate", {
    request: input.request.trim(),
    folders: input.folders.join(", "),
    current: input.current,
    stepsFrom: MIN_STEPS + 2,
    format: instructionsFrom(input.authoring),
    retry: retry ? "yes" : "",
    errors: bullets(retry?.errors, 15),
    previous: retry ? (retry.previous.length > 60_000 ? `${retry.previous.slice(0, 60_000)}…` : retry.previous) : "",
  });
}

/** Reads what Claude said: a lesson (with the folder it names, if any), or why it is not usable. A refusal is not an answer: it is sent back. */
export function readAnswer(text: string): Answer {
  const F = loadLabels("lessons/feedback");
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
  if (!lesson.recap || lesson.recap.length < 3) out.push(F.noRecap);
  if (lesson.steps.length < MIN_STEPS) out.push(fillPrompt(F.fewSteps, { steps: lesson.steps.length, min: MIN_STEPS }));
  if (lesson.id.length > MAX_ID) out.push(fillPrompt(F.longId, { max: MAX_ID }));
  return out;
}

export type WriteOptions = {
  input: GenInput;
  ask: (prompt: string) => Promise<string>;
  onStep?: (label: string) => void;
  signal?: AbortSignal;
};

/** Asks Claude for the lesson, checks it, and on a rejection asks again with the reasons, up to MAX_TRIES times. */
export async function writeLesson({ input, ask, onStep, signal }: WriteOptions): Promise<GenResult> {
  let retry: { errors: string[]; previous: string } | undefined;
  let last = "Claude did not give a usable lesson.";
  for (let attempt = 1; attempt <= MAX_TRIES; attempt++) {
    if (signal?.aborted) return { ok: false, error: "Stopped." };
    onStep?.(attempt === 1 ? "Claude is writing the lesson" : `Claude is fixing the lesson (try ${attempt} of ${MAX_TRIES})`);
    let text: string;
    try {
      text = await ask(buildPrompt(input, retry));
    } catch (e) {
      return { ok: false, error: (e as Error).message || last };
    }
    onStep?.("Checking the lesson");
    const answer = readAnswer(text);
    let errors: string[];
    if (answer.kind === "bad") errors = answer.errors;
    else {
      const check = validateLesson(answer.lesson);
      errors = check.ok ? extraProblems(check.lesson) : check.errors;
      if (check.ok && errors.length === 0) return { ok: true, lesson: check.lesson, folder: answer.folder, tries: attempt };
    }
    last = `The lesson did not pass its checks after ${attempt} ${attempt === 1 ? "try" : "tries"}: ${errors[0]}`;
    onStep?.(`The check found ${errors.length} problem${errors.length === 1 ? "" : "s"}`);
    retry = { errors, previous: text.trim() };
  }
  return { ok: false, error: last };
}
