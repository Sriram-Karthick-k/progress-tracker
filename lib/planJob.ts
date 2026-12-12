// Server-only: plans one week by running the user's own `claude` CLI headlessly in this project, the
// same thing as asking Claude Code "plan my week" without leaving the Plan page (see lib/claudeRun.ts for
// the safety rules).
//
// What happens: the app writes what it knows (progress, notes, what is due, the request) to
// content/plans/.work/context.md, Claude reads that and content/plans/rules.md, writes
// content/plans/<monday>.json, and keeps running `node scripts/plan-tools.mjs check <monday>` until it
// prints READY. A plan that never passes is discarded, and the plan the week had before comes back.

import type { ChildProcess } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { findClaude, killTree, runClaude, textOf } from "./claudeRun";
import { buildContext, planFile, stampPlan, writeSettings, type PlanRequest } from "./plan";
import { addDays, mondayOf, parsePlan, isDateString } from "./planParse";

export type PlanJobState = "running" | "done" | "failed" | "stopped";
export type PlanJobView = {
  id: string;
  week: string;
  hoursPerDay: number;
  state: PlanJobState;
  startedAt: number;
  endedAt: number | null;
  steps: string[];
  error: string | null;
  costUsd: number | null;
};

const MAX_MINUTES = 15;

type Job = PlanJobView & { req: PlanRequest; child: ChildProcess | null; timer: NodeJS.Timeout | null; lastCheck: "READY" | "NOT READY" | null; backup: string | null };
const g = ((globalThis as unknown as { __planJob?: { job: Job | null } }).__planJob ??= { job: null });

export function planJobView(): PlanJobView | null {
  const j = g.job;
  if (!j) return null;
  const { req: _r, child: _c, timer: _t, lastCheck: _l, backup: _b, ...view } = j;
  void _r, _c, _t, _l, _b;
  return { ...view, steps: view.steps.slice(-14) };
}

function promptFor(week: string) {
  return [
    `Plan the study week that starts on Monday ${week} for the user.`,
    "First read content/plans/rules.md completely and follow it exactly.",
    "Then read content/plans/.work/context.md: it holds everything about the user and the request, and the ids you may use. Read files with the Read tool; the shell is only for the check command.",
    `Work on your own, without asking questions. Write the plan to content/plans/${week}.json.`,
    `Run node scripts/plan-tools.mjs check ${week} and fix everything until it prints READY.`,
    "Finish with a reply of at most three lines: what the week focuses on and why.",
  ].join(" ");
}

const base = (p: unknown) => path.basename(String(p ?? ""));

/** A short label for what Claude is doing, or null for steps not worth showing. */
function stepLabel(name: string, input: Record<string, unknown> | undefined): string | null {
  if (name === "Bash" || name === "PowerShell") return /plan-tools\.mjs\s+check/.test(String(input?.command ?? "")) ? "Checking the plan" : "Running a helper command";
  if (name === "Write" || name === "Edit") return /\.json$/i.test(String(input?.file_path ?? "")) ? "Writing the week" : null;
  if (name === "Read") {
    const f = String(input?.file_path ?? "").replace(/\\/g, "/");
    if (/plans\/rules\.md$/i.test(f)) return "Reading the rules";
    if (/\.work\/context\.md$/i.test(f)) return "Reading your progress";
    if (/content\/notes\//i.test(f)) return `Reading your note ${base(f)}`;
    return null;
  }
  if (name === "Glob" || name === "Grep") return "Looking through your notes";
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
        push(j, m[1] === "READY" ? "The plan passed its checks" : `The check found ${m[4]} problem${m[4] === "1" ? "" : "s"}, fixing`);
      }
    }
  } else if (ev.type === "result") {
    if (typeof ev.total_cost_usd === "number") j.costUsd = ev.total_cost_usd;
    if (ev.is_error) j.error = String(ev.result ?? "Claude stopped with an error.").slice(0, 300);
  }
}

/** Puts the week's plan file back the way it was before the job (or removes the new one). */
function restore(j: Job) {
  const file = planFile(j.week);
  try {
    if (j.backup !== null) fs.writeFileSync(file, j.backup, "utf8");
    else fs.rmSync(file, { force: true });
  } catch {
    /* best effort */
  }
}

function finish(j: Job, code: number | null) {
  if (j.endedAt) return; // "error" and "close" can both fire
  if (j.timer) clearTimeout(j.timer);
  j.timer = null;
  j.child = null;
  j.endedAt = Date.now();
  if (j.state === "stopped") return;

  let plan = null;
  try {
    plan = fs.statSync(planFile(j.week)).mtimeMs >= j.startedAt - 1000 ? parsePlan(fs.readFileSync(planFile(j.week), "utf8")) : null;
  } catch {
    /* nothing was written */
  }
  if (plan && j.lastCheck === "READY") {
    stampPlan(j.week, { hoursPerDay: j.req.hoursPerDay, daysOff: j.req.weekdaysOff.map((d) => addDays(j.week, d)), focus: j.req.focus });
    j.state = "done";
    j.error = null;
    return;
  }
  j.state = "failed";
  if (plan) {
    restore(j);
    j.error = "The plan did not pass its checks, so it was discarded. Try again.";
  } else if (!j.error) {
    j.error = code === 0 ? "Claude finished without writing a plan." : "Claude stopped before it finished. Try again.";
  }
}

/** The Monday a request means: "this", "next", or a Monday date. */
export function resolveWeek(w: unknown, today = new Date()): string | null {
  const thisWeek = mondayOf(`${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`);
  if (w === "this") return thisWeek;
  if (w === "next") return addDays(thisWeek, 7);
  if (isDateString(w) && mondayOf(w) === w && w >= thisWeek && w <= addDays(thisWeek, 28)) return w;
  return null;
}

export function startPlanJob(req: PlanRequest): { ok: true; job: PlanJobView } | { ok: false; error: string } {
  if (g.job?.state === "running") return { ok: false, error: "A plan is already being made." };
  const claude = findClaude();
  if (!claude) return { ok: false, error: "The claude command was not found on this PC." };

  writeSettings({ hoursPerDay: req.hoursPerDay, weekdaysOff: req.weekdaysOff, focus: req.focus });
  buildContext(req);

  let backup: string | null = null;
  try {
    backup = fs.readFileSync(planFile(req.week), "utf8");
  } catch {
    /* a new week */
  }
  const job: Job = {
    id: `${Date.now()}`,
    week: req.week,
    hoursPerDay: req.hoursPerDay,
    state: "running",
    startedAt: Date.now(),
    endedAt: null,
    steps: ["Starting Claude"],
    error: null,
    costUsd: null,
    req,
    child: null,
    timer: null,
    lastCheck: null,
    backup,
  };
  g.job = job;
  push(job, "Collecting what you have studied");

  const run = runClaude({
    claude,
    prompt: promptFor(req.week),
    allowedTools: "Read,Glob,Grep,Edit(/content/plans/**),Write(/content/plans/**),Bash(node scripts/plan-tools.mjs:*),PowerShell(node scripts/plan-tools.mjs:*)",
    // DSA practice sessions are blind: the planner knows their number and state, never their problems
    disallowedTools: "Read(/content/notes/practice/**)",
    maxMinutes: MAX_MINUTES,
    logFile: path.join(process.cwd(), "content", "plans", ".work", "last-run.jsonl"),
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
  return { ok: true, job: planJobView()! };
}

export function stopPlanJob(): boolean {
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
  try {
    if (fs.statSync(planFile(j.week)).mtimeMs >= j.startedAt - 1000) restore(j); // a half-written plan is not a plan
  } catch {
    /* nothing written */
  }
  return true;
}
