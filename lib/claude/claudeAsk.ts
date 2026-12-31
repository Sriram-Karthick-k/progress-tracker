// Server-only: one question to the user's own `claude`, with no tools, and the checking of its answer. Its default system prompt is
// content/prompts/shared/ask.md. Shared by the
// analysis jobs (lib/interview/interviewAnalyze.ts) and the design-question writer (lib/interview/interviewDesign.ts).

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { findClaude, killTree, runClaude, textOf } from "./claudeRun";
import { renderPrompt } from "./promptFile";
import type { Validation } from "../interview/interviewValidate";

export type AskOptions = { system?: string; effort?: "low" | "medium"; maxMinutes?: number; /** Aborting stops the run and rejects with "Stopped." */ signal?: AbortSignal };

/** One run of the user's own `claude` with no tools. The prompt goes in through stdin: it can be longer than a command line may be. */
export function claudeAsk(prompt: string, opts: AskOptions = {}): Promise<string> {
  return new Promise((resolve, reject) => {
    const claude = findClaude();
    if (!claude) return reject(new Error("Claude is not installed on this PC."));
    const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "interview-ask-"));
    let text = "";
    let failure = "";
    let settled = false;
    const end = (fn: () => void) => {
      if (settled) return;
      settled = true;
      fs.rmSync(cwd, { recursive: true, force: true });
      fn();
    };
    const run = runClaude({
      claude,
      inputFormat: "stream-json",
      tools: "",
      systemPrompt: opts.system ?? renderPrompt("shared/ask", {}),
      effort: opts.effort ?? "medium",
      cwd,
      maxMinutes: opts.maxMinutes ?? 6,
      onEvent: (ev) => {
        if (ev.type !== "result") return;
        if (ev.is_error || (ev.subtype && ev.subtype !== "success")) failure = String(ev.result ?? "Claude stopped with an error.").slice(0, 200);
        else text = typeof ev.result === "string" ? ev.result : textOf(ev.result);
        run.end?.(); // one question, one answer: let the process finish
      },
      onClose: (code) => end(() => (text ? resolve(text) : reject(new Error(failure || `Claude stopped without an answer (exit code ${code ?? "?"}).`)))),
      onError: (message) => end(() => reject(new Error(message))),
      onTimeout: () => end(() => reject(new Error("Claude took too long to answer."))),
    });
    if (opts.signal) {
      const stop = () => end(() => {
        if (run.child) killTree(run.child);
        if (run.timer) clearTimeout(run.timer);
        reject(new Error("Stopped."));
      });
      if (opts.signal.aborted) stop();
      else opts.signal.addEventListener("abort", stop, { once: true });
    }
    if (!run.send?.(prompt)) end(() => reject(new Error("Claude could not be given the question.")));
  });
}

/** The first JSON object in an answer, with or without a markdown fence around it. */
export function extractJson(text: string): unknown {
  const t = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try {
    return JSON.parse(t);
  } catch {
    /* maybe there is prose around it */
  }
  const a = t.indexOf("{");
  const b = t.lastIndexOf("}");
  if (a >= 0 && b > a) {
    try {
      return JSON.parse(t.slice(a, b + 1));
    } catch {
      /* fall through */
    }
  }
  throw new Error("not JSON");
}

/** Asks, checks, and on a rejection asks once more with the reasons. */
export async function askValidated<T>(deps: { ask: (prompt: string) => Promise<string> }, build: (rejected?: string[]) => string, validate: (raw: unknown) => Validation<T>): Promise<Validation<T>> {
  let rejected: string[] | undefined;
  let last: string[] = ["no answer"];
  for (let attempt = 0; attempt < 2; attempt++) {
    let answer: string;
    try {
      answer = await deps.ask(build(rejected));
    } catch (e) {
      last = [(e as Error).message];
      continue;
    }
    let raw: unknown;
    try {
      raw = extractJson(answer);
    } catch {
      rejected = last = ["The answer was not a single JSON object."];
      continue;
    }
    const v = validate(raw);
    if (v.ok) return v;
    rejected = last = v.errors;
  }
  return { ok: false, errors: last };
}
