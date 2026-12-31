// Server-only: creates a practice session by running the user's own `claude` CLI headlessly in this
// project (the same thing as pasting the prompt into Claude Code, without leaving the page).
//
// Safety, because this starts a program that can edit files:
//  - only one job at a time, started from a page on this PC (see lib/server/localOnly.ts);
//  - the prompt is fixed: only the kind and the count come from the browser, never free text;
//  - the CLI may only read files, write inside content/notes/practice/, and run our own helper
//    (node scripts/practice-tools.mjs ...). Everything else is denied (permission mode dontAsk);
//  - user-level settings, plugins, hooks and MCP servers are not loaded; a spending cap and a time cap apply.
//
// A MySQL session is checked by running each task on the MySQL container, so before Claude is started the job makes sure
// MySQL is up: it wakes Rancher/Docker Desktop when that is off or asleep, starts the container, and waits (lib/practice/mysqlEngine.ts
// ensureEngineReady). Without that, a session was written, could not be checked, and was thrown away as "did not pass its checks".
// When a written session is discarded the message says the real reason (time, spending, the failing check lines).
//
// The page only ever sees short step labels ("Checking LeetCode problem 787"), never what Claude says,
// because a DSA session is blind: even a remark like "this one is a classic DP" would spoil it.

import type { ChildProcess } from "node:child_process";
import { randomInt } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { findClaude, killTree, runClaude, textOf } from "./claudeRun";
import { ensureEngineReady } from "../practice/mysqlEngine";
import { renderPrompt } from "./promptFile";
import { PRACTICE_DIR, nextSessionNumber } from "../practice/practice";
import { CEILINGS, CEILING_LABEL, MAX_BOX_MINUTES, MIN_BOX_MINUTES, SESSION_MAX, formatTimeBox, parseSession, withinCeiling, type Ceiling, type SessionKind } from "../practice/practiceParse";

export type JobTrack = SessionKind;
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
/** How long a MySQL session waits for Docker and the container before Claude is started at all (a cold start of the VM takes a minute or two). */
const ENGINE_WAIT_MS = 8 * 60_000;
/** Everything Claude printed in the last run, for working out why a session failed. Local, git-ignored, never shown in the page. */
const LOG_FILE = path.join(process.cwd(), "data", "practice-job.log");
const LIMITS: Record<JobTrack, number> = SESSION_MAX;
const NOUN: Record<JobTrack, string> = { dsa: "problems", mysql: "tasks", lld: "design problems", hld: "design problems" };

type Job = JobView & {
  child: ChildProcess | null;
  lastCheck: "READY" | "NOT READY" | null;
  timer: NodeJS.Timeout | null;
  /** The FAIL lines of the last check (MySQL only: a DSA set is blind and its check lines could give a problem away). */
  failures: string[];
  /** Why Claude stopped early (time, spending, steps), in our own words. */
  stopReason: string | null;
};
const g = ((globalThis as unknown as { __practiceJob?: { job: Job | null } }).__practiceJob ??= { job: null });

export { findClaude };

export function jobView(): JobView | null {
  const j = g.job;
  if (!j) return null;
  const { child: _c, lastCheck: _l, timer: _t, failures: _f, stopReason: _s, ...view } = j;
  void _c, _l, _t, _f, _s;
  return { ...view, steps: view.steps.slice(-14) };
}

/**
 * The fixed prompt of a job: the prompt in the file content/prompts/practice/generate.md with its values filled in (read again on every
 * job, so an edit there applies at once). The seed is made by this code, fresh for every job, and goes into the `pool` command: what the session is
 * about is a random draw the tool makes from it (lib/practice/practiceDraw.ts), never the model's own taste, which kept bringing the same
 * patterns, the same kinds of query and the same tables back.
 */
export function promptFor(track: JobTrack, n: number, count: number, box: number | null, level: Ceiling | null, seed: number): string {
  return renderPrompt(
    "practice/generate",
    {
      number: n,
      track,
      count,
      seed,
      timeBox: box ? formatTimeBox(box) : "",
      difficulty: level ?? "",
      difficultyLabel: level ? CEILING_LABEL[level] : "",
      poolFlags: level ? ` --difficulty ${level}` : "",
      checkFlags: `${box ? ` --time-box ${box}` : ""}${level ? ` --difficulty ${level}` : ""}`,
    },
    { join: true }
  );
}

const base = (p: unknown) => path.basename(String(p ?? ""));

/** The "FAIL ..." lines of a check's output, shortened: what a MySQL session got wrong, for the message. */
export function checkFailures(output: string, max = 3): string[] {
  return [...output.matchAll(/^FAIL\s+(.+)$/gm)].map((m) => m[1].trim().replace(/\s+/g, " ").slice(0, 160)).slice(0, max);
}

/** Why a written session was thrown away because it never passed its checks. The real reason, not a general one. */
export function discardMessage(j: { lastCheck: "READY" | "NOT READY" | null; stopReason: string | null; failures: string[] }): string {
  if (j.stopReason) return `${j.stopReason} The unfinished session was discarded. Try again.`;
  if (j.lastCheck === null) return "Claude wrote a session but never ran its checks, so it was discarded. Try again.";
  const why = j.failures.length ? ` (${j.failures.join("; ")})` : "";
  return `The session did not pass its checks${why}, so it was discarded. Try again.`;
}

/** A short, harmless label for what Claude is doing, or null for steps not worth showing. */
function stepLabel(name: string, input: Record<string, unknown> | undefined): string | null {
  if (name === "Bash" || name === "PowerShell") {
    const c = String(input?.command ?? "");
    if (/practice-tools\.mjs\s+pool/.test(c)) return "Drawing what this session is about at random";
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
      const output = textOf(c.content);
      const m = output.match(/^(NOT READY|READY): (\d+) passed, (\d+) warnings?, (\d+) failed/m);
      if (m) {
        j.lastCheck = m[1] as "READY" | "NOT READY";
        j.failures = j.track !== "dsa" && m[1] === "NOT READY" ? checkFailures(output) : []; // a DSA set is blind: its check lines could give a problem away
        push(j, m[1] === "READY" ? `Check passed (${m[2]} checks)` : `Check found ${m[4]} problem${m[4] === "1" ? "" : "s"}, fixing`);
      }
    }
  } else if (ev.type === "result") {
    if (typeof ev.total_cost_usd === "number") j.costUsd = ev.total_cost_usd;
    if (ev.is_error) j.error = String(ev.result ?? "Claude stopped with an error.").slice(0, 300);
    if (ev.subtype === "error_max_budget_usd") j.stopReason = "Claude reached its spending limit before the session passed its checks.";
    else if (ev.subtype === "error_max_turns") j.stopReason = "Claude ran out of steps before the session passed its checks.";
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
      j.lastCheck !== "READY" ? discardMessage(j)
      : !boxOk ? `The session did not get the ${formatTimeBox(j.timeBoxMinutes!)} time box, so it was discarded. Try again.`
      : `The session was harder than "${CEILING_LABEL[j.difficulty!]}", so it was discarded. Try again.`;
  } else if (!j.error) {
    j.error = code === 0 ? "Claude finished without writing a session note." : "Claude stopped before it finished. Try again.";
  }
}

/** A MySQL session is checked by running every task on the container, so MySQL must be up before Claude starts. Null when it is. */
async function prepareMysql(job: Job): Promise<string | null> {
  try {
    const st = await ensureEngineReady({ maxMs: ENGINE_WAIT_MS, onStep: (label) => push(job, label), shouldStop: () => job.state !== "running" });
    if (st.state === "ready" || job.state !== "running") return null;
    return `MySQL is not running, so no session was made and nothing was spent on Claude. ${st.detail}`;
  } catch (e) {
    return `MySQL could not be started, so no session was made: ${(e as Error).message}`;
  }
}

export function startJob(track: JobTrack, count: number, timeBoxMinutes: number | null = null, difficulty: Ceiling | null = null): { ok: true; job: JobView } | { ok: false; error: string } {
  if (g.job?.state === "running") return { ok: false, error: "A session is already being created." };
  if (!(track in LIMITS)) return { ok: false, error: "Unknown kind." };
  if (!Number.isInteger(count) || count < 1 || count > LIMITS[track]) return { ok: false, error: `Ask for 1 to ${LIMITS[track]} ${NOUN[track]} per session.` };
  if (timeBoxMinutes !== null && (!Number.isInteger(timeBoxMinutes) || timeBoxMinutes < MIN_BOX_MINUTES || timeBoxMinutes > MAX_BOX_MINUTES)) return { ok: false, error: "The time box must be 5 minutes to 60 days." };
  if (difficulty !== null && !CEILINGS.includes(difficulty)) return { ok: false, error: "The difficulty must be Easy only, Up to Medium or Up to Hard." };
  const claude = findClaude();
  if (!claude) return { ok: false, error: "The claude command was not found on this PC." };

  const number = nextSessionNumber();
  const effective = difficulty === "hard" ? null : difficulty; // Up to Hard is the usual ramp: nothing to add
  let prompt: string;
  try {
    prompt = promptFor(track, number, count, timeBoxMinutes, effective, randomInt(1, 2 ** 31 - 1));
  } catch (e) {
    return { ok: false, error: `The prompt could not be made, so nothing was started: ${(e as Error).message}` };
  }

  const job: Job = {
    id: `${Date.now()}`,
    track,
    count,
    timeBoxMinutes,
    difficulty: effective,
    number,
    state: "running",
    startedAt: Date.now(),
    endedAt: null,
    steps: [track === "mysql" ? "Checking that MySQL is running" : "Starting Claude"],
    error: null,
    title: null,
    costUsd: null,
    child: null,
    lastCheck: null,
    timer: null,
    failures: [],
    stopReason: null,
  };
  g.job = job;

  const launch = () => {
    const run = runClaude({
      claude,
      prompt,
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
        job.stopReason = `Claude ran out of time (${MAX_MINUTES} minutes) before the session passed its checks.`;
      },
      logFile: LOG_FILE,
    });
    job.child = run.child;
    job.timer = run.timer;
  };

  if (track === "mysql") {
    void prepareMysql(job).then((problem) => {
      if (job.state !== "running") return; // stopped while waiting
      if (problem) {
        job.state = "failed";
        job.error = problem;
        job.endedAt = Date.now();
        return;
      }
      push(job, "Starting Claude");
      launch();
    });
  } else launch();
  return { ok: true, job: jobView()! };
}

export function stopJob(): boolean {
  const j = g.job;
  if (!j || j.state !== "running") return false;
  const child = j.child; // none yet while MySQL is being got ready
  j.state = "stopped";
  j.error = "Stopped.";
  j.endedAt = Date.now();
  j.child = null;
  if (j.timer) clearTimeout(j.timer);
  j.timer = null;
  if (child) killTree(child);
  // a note it had already started writing is not a finished session
  try {
    const file = path.join(PRACTICE_DIR, `practice-${j.number}.md`);
    if (fs.statSync(file).mtimeMs >= j.startedAt - 1000) fs.rmSync(file, { force: true });
  } catch {
    /* nothing written */
  }
  return true;
}
