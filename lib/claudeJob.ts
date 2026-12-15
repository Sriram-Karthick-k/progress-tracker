// Server-only: creates a practice session by running the user's own `claude` CLI headlessly in this
// project (the same thing as pasting the prompt into Claude Code, without leaving the page).
//
// Safety, because this starts a program that can edit files:
//  - only one job at a time, started from a page on this PC (see lib/localOnly.ts);
//  - the prompt is fixed: only the kind and the count come from the browser, never free text;
//  - the CLI may only read files, write inside content/notes/practice/, and run our own helper
//    (node scripts/practice-tools.mjs ...). Everything else is denied (permission mode dontAsk);
//  - user-level settings, plugins, hooks and MCP servers are not loaded; a spending cap and a time cap apply.
//
// The page only ever sees short step labels ("Checking LeetCode problem 787"), never what Claude says,
// because a DSA session is blind: even a remark like "this one is a classic DP" would spoil it.

import type { ChildProcess } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { findClaude, killTree, runClaude, textOf } from "./claudeRun";
import { PRACTICE_DIR, nextSessionNumber } from "./practice";
import { CEILINGS, CEILING_LABEL, MAX_BOX_MINUTES, MIN_BOX_MINUTES, formatTimeBox, parseSession, withinCeiling, type Ceiling } from "./practiceParse";

export type JobTrack = "dsa" | "mysql";
export type JobState = "running" | "done" | "failed" | "stopped";
export type JobView = {
  id: string;
  track: JobTrack;
  count: number;
  timeBoxMinutes: number | null; // chosen by the user, or null for the default (30 min per problem, 15 per task)
  difficulty: Ceiling | null; // "easy" or "medium": the hardest level allowed; null for the usual easy-to-hard ramp up to Hard
  number: number;
  state: JobState;
  startedAt: number;
  endedAt: number | null;
  steps: string[];
  error: string | null;
  title: string | null;
  costUsd: number | null;
};

const MAX_MINUTES = 20;
const LIMITS: Record<JobTrack, number> = { dsa: 25, mysql: 12 };

type Job = JobView & { child: ChildProcess | null; lastCheck: "READY" | "NOT READY" | null; timer: NodeJS.Timeout | null };
const g = ((globalThis as unknown as { __practiceJob?: { job: Job | null } }).__practiceJob ??= { job: null });

export { findClaude };

export function jobView(): JobView | null {
  const j = g.job;
  if (!j) return null;
  const { child: _c, lastCheck: _l, timer: _t, ...view } = j;
  void _c, _l, _t;
  return { ...view, steps: view.steps.slice(-14) };
}

function promptFor(track: JobTrack, n: number, count: number, box: number | null, level: Ceiling | null) {
  const goal = track === "dsa" ? `Create practice ${n}: DSA, a blind set of ${count} problems.` : `Create practice ${n}: MySQL, ${count} tasks.`;
  return [
    goal,
    box ? `The user chose the time box: ${formatTimeBox(box)} in total. Use exactly that on the facts line, as the overview says for a custom time box.` : "",
    level ? `The user chose the difficulty: ${CEILING_LABEL[level]}. Follow the overview's section for a difficulty the user chose; no problem or task may be harder than that.` : "",
    "First read content/notes/practice/overview.md completely and follow it exactly.",
    `Work on your own, without asking questions. The note must be content/notes/practice/practice-${n}.md.`,
    `Run node scripts/practice-tools.mjs check ${n}${box ? ` --time-box ${box}` : ""}${level ? ` --difficulty ${level}` : ""} and fix everything until it prints READY.`,
    "Finish with the short reply the overview describes.",
  ]
    .filter(Boolean)
    .join(" ");
}

const base = (p: unknown) => path.basename(String(p ?? ""));

/** A short, harmless label for what Claude is doing, or null for steps not worth showing. */
function stepLabel(name: string, input: Record<string, unknown> | undefined): string | null {
  if (name === "Bash" || name === "PowerShell") {
    const c = String(input?.command ?? "");
    if (/practice-tools\.mjs\s+pool/.test(c)) return "Reading what you have solved and what past sessions used";
    if (/practice-tools\.mjs\s+export/.test(c)) return "Reading what you have solved";
    const show = c.match(/practice-tools\.mjs\s+show\s+(\S+)/);
    if (show) return `Checking LeetCode problem ${show[1]}`;
    if (/practice-tools\.mjs\s+solved/.test(c)) return "Checking none of them are solved yet";
    if (/practice-tools\.mjs\s+check/.test(c)) return "Verifying the session";
    return "Running a helper command";
  }
  if (name === "Write" || name === "Edit") return `Writing ${base(input?.file_path)}`;
  if (name === "Read") return /overview\.md$/i.test(String(input?.file_path ?? "")) ? "Reading the rules" : null;
  return null;
}

function push(j: Job, label: string) {
  if (j.steps[j.steps.length - 1] !== label) j.steps.push(label);
  if (j.steps.length > 80) j.steps.splice(0, j.steps.length - 80);
}

function handleEvent(j: Job, ev: Record<string, any>) {
  if (ev.type === "assistant") {
    for (const c of ev.message?.content ?? []) {
      if (c?.type !== "tool_use") continue;
      const label = stepLabel(String(c.name), c.input);
      if (label) push(j, label);
    }
  } else if (ev.type === "user") {
    for (const c of ev.message?.content ?? []) {
      if (c?.type !== "tool_result") continue;
      const m = textOf(c.content).match(/^(NOT READY|READY): (\d+) passed, (\d+) warnings?, (\d+) failed/m);
      if (m) {
        j.lastCheck = m[1] as "READY" | "NOT READY";
        push(j, m[1] === "READY" ? `Check passed (${m[2]} checks)` : `Check found ${m[4]} problem${m[4] === "1" ? "" : "s"}, fixing`);
      }
    }
  } else if (ev.type === "result") {
    if (typeof ev.total_cost_usd === "number") j.costUsd = ev.total_cost_usd;
    if (ev.is_error) j.error = String(ev.result ?? "Claude stopped with an error.").slice(0, 300);
  }
}

function finish(j: Job, code: number | null) {
  if (j.endedAt) return; // "error" and "close" can both fire
  if (j.timer) clearTimeout(j.timer);
  j.timer = null;
  j.child = null;
  j.endedAt = Date.now();
  if (j.state === "stopped") return;

  const file = path.join(PRACTICE_DIR, `practice-${j.number}.md`);
  let written = false;
  try {
    written = fs.statSync(file).mtimeMs >= j.startedAt - 1000;
  } catch {
    /* nothing was written */
  }
  const session = written ? parseSession(path.basename(file), fs.readFileSync(file, "utf8")) : null;
  const boxOk = !j.timeBoxMinutes || session?.timeBoxMinutes === j.timeBoxMinutes;
  const levelOk = !j.difficulty || (!!session && withinCeiling(session, j.difficulty));
  if (session && j.lastCheck === "READY" && boxOk && levelOk) {
    j.state = "done";
    j.title = session.title;
    j.error = null;
    return;
  }
  j.state = "failed";
  if (written) {
    // never leave a half-made session in the list
    fs.rmSync(file, { force: true });
    j.error =
      j.lastCheck !== "READY" ? "The session did not pass its checks, so it was discarded. Try again."
      : !boxOk ? `The session did not get the ${formatTimeBox(j.timeBoxMinutes!)} time box, so it was discarded. Try again.`
      : `The session was harder than "${CEILING_LABEL[j.difficulty!]}", so it was discarded. Try again.`;
  } else if (!j.error) {
    j.error = code === 0 ? "Claude finished without writing a session note." : "Claude stopped before it finished. Try again.";
  }
}

export function startJob(track: JobTrack, count: number, timeBoxMinutes: number | null = null, difficulty: Ceiling | null = null): { ok: true; job: JobView } | { ok: false; error: string } {
  if (g.job?.state === "running") return { ok: false, error: "A session is already being created." };
  if (!(track in LIMITS)) return { ok: false, error: "Unknown kind." };
  if (!Number.isInteger(count) || count < 1 || count > LIMITS[track]) return { ok: false, error: `Ask for 1 to ${LIMITS[track]} ${track === "dsa" ? "problems" : "tasks"} per session.` };
  if (timeBoxMinutes !== null && (!Number.isInteger(timeBoxMinutes) || timeBoxMinutes < MIN_BOX_MINUTES || timeBoxMinutes > MAX_BOX_MINUTES)) return { ok: false, error: "The time box must be 5 minutes to 60 days." };
  if (difficulty !== null && !CEILINGS.includes(difficulty)) return { ok: false, error: "The difficulty must be Easy only, Up to Medium or Up to Hard." };
  const claude = findClaude();
  if (!claude) return { ok: false, error: "The claude command was not found on this PC." };

  const number = nextSessionNumber();

  const job: Job = {
    id: `${Date.now()}`,
    track,
    count,
    timeBoxMinutes,
    difficulty: difficulty === "hard" ? null : difficulty, // Up to Hard is the usual ramp: nothing to add
    number,
    state: "running",
    startedAt: Date.now(),
    endedAt: null,
    steps: ["Starting Claude"],
    error: null,
    title: null,
    costUsd: null,
    child: null,
    lastCheck: null,
    timer: null,
  };
  g.job = job;

  const run = runClaude({
    claude,
    prompt: promptFor(track, number, count, timeBoxMinutes, job.difficulty),
    allowedTools: "Read,Glob,Grep,Edit(/content/notes/practice/**),Write(/content/notes/practice/**),Bash(node scripts/practice-tools.mjs:*),PowerShell(node scripts/practice-tools.mjs:*)",
    maxMinutes: MAX_MINUTES,
    onEvent: (ev) => handleEvent(job, ev),
    onClose: (code) => finish(job, code),
    onError: (message) => {
      job.error = message;
      finish(job, null);
    },
    onTimeout: () => {
      job.error = `Stopped after ${MAX_MINUTES} minutes.`;
    },
  });
  job.child = run.child;
  job.timer = run.timer;
  return { ok: true, job: jobView()! };
}

export function stopJob(): boolean {
  const j = g.job;
  if (!j || j.state !== "running" || !j.child) return false;
  const child = j.child;
  j.state = "stopped";
  j.error = "Stopped.";
  j.endedAt = Date.now();
  j.child = null;
  if (j.timer) clearTimeout(j.timer);
  j.timer = null;
  killTree(child);
  // a note it had already started writing is not a finished session
  try {
    const file = path.join(PRACTICE_DIR, `practice-${j.number}.md`);
    if (fs.statSync(file).mtimeMs >= j.startedAt - 1000) fs.rmSync(file, { force: true });
  } catch {
    /* nothing written */
  }
  return true;
}
