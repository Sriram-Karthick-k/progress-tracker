// The weekly plan: one JSON file per week, content/plans/<monday>.json, written by Claude (see
// content/plans/rules.md) and changed afterwards by the Plan page (ticks, moving a task to another day).
//
// This file is PURE and imports nothing, so the Plan page, the API and scripts/plan-tools.mjs (plain
// Node, type-stripping) can all load it. It holds the types, the date helpers, the rules a finished plan
// must pass (`validatePlan`) and what makes a task count as done (`taskState`).

export type TaskKind = "learn" | "revise" | "dsa" | "practice" | "other";
export const TASK_KINDS: readonly TaskKind[] = ["learn", "revise", "dsa", "practice", "other"];

/** A practice session the plan asks for that does not exist yet: the page offers a "Create" button for it. */
export type PracticeSpec = { track: "dsa" | "mysql"; count: number; timeBoxMinutes: number | null };

export type PlanTask = {
  id: string;
  kind: TaskKind;
  title: string;
  minutes: number;
  /** A tracker id (p-lc15, r-java-streams, t-...) or "practice:<n>". Tasks with one open the real thing and tick themselves. */
  ref?: string;
  /** One short line: why this, why now. */
  why?: string;
  /** An "other" task can point at one of the user's own notes: "/notebook/<folder>/<note>". */
  href?: string;
  practice?: PracticeSpec;
  /** Ticked by hand. */
  done?: boolean;
};

export type PlanDay = { date: string; focus?: string; tasks: PlanTask[] };

export type PlanGoal = { hoursPerDay: number; daysOff: string[]; focus: string };

export type Plan = {
  /** The Monday of the week, YYYY-MM-DD. Also the file name. */
  week: string;
  summary: string;
  days: PlanDay[];
  goal?: PlanGoal;
  generatedAt?: number;
};

/* ----------------------------------- dates ----------------------------------- */

const pad = (n: number) => String(n).padStart(2, "0");
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export const isDateString = (s: unknown): s is string => typeof s === "string" && DATE_RE.test(s) && !Number.isNaN(new Date(s + "T00:00:00").getTime());

/** Local YYYY-MM-DD of a Date. */
export const dateString = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

const parse = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
};

export const addDays = (s: string, n: number) => {
  const d = parse(s);
  d.setDate(d.getDate() + n);
  return dateString(d);
};

/** The Monday on or before a date. */
export function mondayOf(s: string): string {
  const d = parse(s);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return dateString(d);
}

/** Local midnight of a date, in epoch ms. */
export const startOfDay = (s: string) => parse(s).getTime();

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
export const weekdayOf = (s: string) => (parse(s).getDay() + 6) % 7; // 0 = Monday
export const shortDate = (s: string) => `${parse(s).getDate()} ${MONTHS[parse(s).getMonth()]}`;

/** "14 to 20 Dec" or "28 Dec to 3 Jan". */
export function weekLabel(week: string): string {
  const a = parse(week);
  const b = parse(addDays(week, 6));
  return a.getMonth() === b.getMonth() ? `${a.getDate()} to ${b.getDate()} ${MONTHS[b.getMonth()]}` : `${shortDate(week)} to ${shortDate(addDays(week, 6))}`;
}

/* --------------------------------- reading a plan --------------------------------- */

const num = (v: unknown, dflt: number) => (typeof v === "number" && Number.isFinite(v) ? v : dflt);
const str = (v: unknown) => (typeof v === "string" ? v : "");

function readTask(raw: unknown): PlanTask | null {
  if (!raw || typeof raw !== "object") return null;
  const t = raw as Record<string, unknown>;
  const kind = TASK_KINDS.includes(t.kind as TaskKind) ? (t.kind as TaskKind) : "other";
  const out: PlanTask = { id: str(t.id), kind, title: str(t.title), minutes: num(t.minutes, 30) };
  if (typeof t.ref === "string" && t.ref) out.ref = t.ref;
  if (typeof t.why === "string" && t.why) out.why = t.why;
  if (typeof t.href === "string" && t.href.startsWith("/notebook/")) out.href = t.href;
  if (t.done === true) out.done = true;
  const p = t.practice as Record<string, unknown> | undefined;
  if (p && typeof p === "object" && (p.track === "dsa" || p.track === "mysql")) {
    out.practice = { track: p.track, count: num(p.count, 5), timeBoxMinutes: typeof p.timeBoxMinutes === "number" ? p.timeBoxMinutes : null };
  }
  return out.id && out.title ? out : null;
}

/** A plan as the page shows it. Lenient: unusable tasks are dropped, a missing day is an empty day. Null if it is not a plan at all. */
export function parsePlan(text: string): Plan | null {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (!isDateString(r.week)) return null;
  const week = r.week;
  const given = Array.isArray(r.days) ? (r.days as Record<string, unknown>[]) : [];
  const days: PlanDay[] = [];
  for (let i = 0; i < 7; i++) {
    const date = addDays(week, i);
    const d = given.find((x) => x && x.date === date);
    const tasks = d && Array.isArray(d.tasks) ? (d.tasks.map(readTask).filter(Boolean) as PlanTask[]) : [];
    days.push({ date, ...(d && typeof d.focus === "string" && d.focus ? { focus: d.focus } : {}), tasks });
  }
  const plan: Plan = { week, summary: str(r.summary), days };
  const g = r.goal as Record<string, unknown> | undefined;
  if (g && typeof g === "object") {
    plan.goal = { hoursPerDay: num(g.hoursPerDay, 2), daysOff: Array.isArray(g.daysOff) ? g.daysOff.filter(isDateString) : [], focus: str(g.focus) };
  }
  if (typeof r.generatedAt === "number") plan.generatedAt = r.generatedAt;
  return plan;
}

export const taskCount = (p: Plan) => p.days.reduce((n, d) => n + d.tasks.length, 0);
export const dayMinutes = (d: PlanDay) => d.tasks.reduce((n, t) => n + t.minutes, 0);

/** "1h 30m", "45m". */
export const minutesText = (m: number) => (m >= 60 ? `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ""}` : `${m}m`);

/* ----------------------------------- progress of a task ----------------------------------- */

/** What the tracker knows about one item (a problem or a topic). */
export type ItemState = { status: string; touched: number | null; revisit: boolean };
export type PracticeState = "Ready" | "In progress" | "Finished";

export type TaskState = { state: "done" | "doing" | "todo"; auto: boolean };

/**
 * Whether a task is done, and whether the page worked that out by itself.
 * - dsa, learn: the item is Done in the tracker.
 * - revise: the item was touched (status, confidence or flag) on or after the day it was planned.
 * - practice with a session: the session is Finished.
 * - anything else, or ticked by hand: done by hand.
 */
export function taskState(task: PlanTask, date: string, item: ItemState | null, practice: PracticeState | null): TaskState {
  if (task.done) return { state: "done", auto: false };
  if (task.ref && task.kind === "practice") {
    if (practice === "Finished") return { state: "done", auto: true };
    if (practice === "In progress") return { state: "doing", auto: true };
    return { state: "todo", auto: true };
  }
  if (task.ref && item) {
    if (task.kind === "revise") return item.touched !== null && item.touched >= startOfDay(date) ? { state: "done", auto: true } : { state: "todo", auto: true };
    if (item.status === "DONE") return { state: "done", auto: true };
    if (item.status === "LEARNING" || item.status === "ATTEMPTED") return { state: "doing", auto: true };
    return { state: "todo", auto: true };
  }
  return { state: "todo", auto: false };
}

/* ----------------------------------- the rules ----------------------------------- */

/** What the planner knows when it checks a plan; written next to the context file the planner reads. */
export type CatalogEntry = { kind: "problem" | "topic"; title: string; status: string; confidence: number; revisit: boolean; touched: number | null };
export type PlanContext = {
  today: string;
  week: string;
  hoursPerDay: number;
  /** Dates of this week the user does not study. */
  daysOff: string[];
  catalog: Record<string, CatalogEntry>;
  practice: Record<string, { track: "dsa" | "mysql" | "lld" | "hld"; state: PracticeState }>;
  /** Links of the user's notes ("/notebook/..."), the only ones a task may point at. */
  notes: string[];
  /** The plan already on disk for this week, when re-planning: days before today must stay as they are. */
  previous: Plan | null;
  /** Topics never touched, and items due for revision: the plan should not ignore either. */
  untouchedTopics: number;
  dueCount: number;
};

export type Issue = { level: "pass" | "warn" | "fail"; msg: string };

export const MIN_TASK_MINUTES = 5;
export const MAX_TASK_MINUTES = 240;
export const MAX_NEW_SESSIONS = 2;
export const SESSION_LIMITS = { dsa: 25, mysql: 12 } as const;

/** Key order does not matter when comparing two days. */
function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(",")}]`;
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o).sort().map((k) => `${JSON.stringify(k)}:${stable(o[k])}`).join(",")}}`;
  }
  return JSON.stringify(v);
}

export function validatePlan(raw: unknown, ctx: PlanContext): Issue[] {
  const out: Issue[] = [];
  const ok = (cond: unknown, pass: string, fail: string, level: "fail" | "warn" = "fail") => {
    if (!cond) out.push({ level, msg: fail });
    else if (pass) out.push({ level: "pass", msg: pass });
    return !!cond;
  };
  if (!raw || typeof raw !== "object") return [{ level: "fail", msg: "The file is not a JSON object." }];
  const r = raw as Record<string, unknown>;

  ok(r.week === ctx.week, `week is ${ctx.week}`, `"week" must be "${ctx.week}", found ${JSON.stringify(r.week)}`);
  const summary = str(r.summary).trim();
  ok(summary.length >= 20 && summary.length <= 700, "summary is there", `"summary" must be 20 to 700 characters: what this week is for and why, in plain words (found ${summary.length})`);

  const days = Array.isArray(r.days) ? (r.days as Record<string, unknown>[]) : [];
  const dateOk = days.length === 7 && days.every((d, i) => d && d.date === addDays(ctx.week, i));
  if (!ok(dateOk, "7 days, Monday to Sunday", `"days" must be exactly 7 entries with "date" ${addDays(ctx.week, 0)} to ${addDays(ctx.week, 6)}, in order`)) return out;

  const budget = Math.round(ctx.hoursPerDay * 60);
  const ids = new Set<string>();
  const seen = new Map<string, { kind: TaskKind; date: string }[]>();
  let newSessions = 0;
  const kinds: Record<string, number> = {};
  let totalTasks = 0;

  days.forEach((day, i) => {
    const date = addDays(ctx.week, i);
    const tasks = Array.isArray(day.tasks) ? (day.tasks as Record<string, unknown>[]) : null;
    if (!tasks) {
      ok(false, "", `${date}: "tasks" must be a list (empty for a day off)`);
      return;
    }
    if (day.focus !== undefined) ok(typeof day.focus === "string" && day.focus.length <= 60, "", `${date}: "focus" is a short label (60 characters at most)`);

    // the past stays as it was
    if (date < ctx.today) {
      const before = ctx.previous?.days.find((d) => d.date === date);
      const same = before ? stable(parsePlan(JSON.stringify({ week: ctx.week, days: [day] }))?.days.find((d) => d.date === date)) === stable(before) : tasks.length === 0;
      ok(same, `${date} (past) is unchanged`, `${date} is before today (${ctx.today}): copy that day exactly as it is in the existing plan, or leave it empty if there is none`);
      // what was learned on a past day can still be revised on a later one
      for (const t of tasks) if (typeof t.ref === "string" && TASK_KINDS.includes(t.kind as TaskKind)) seen.set(t.ref, [...(seen.get(t.ref) ?? []), { kind: t.kind as TaskKind, date }]);
      return;
    }

    if (ctx.daysOff.includes(date)) {
      ok(tasks.length === 0, `${date} is a day off and empty`, `${date} is a day off: its tasks must be an empty list`);
      return;
    }

    let minutes = 0;
    tasks.forEach((t, j) => {
      const where = `${date} task ${j + 1}`;
      const id = str(t.id);
      ok(id && !ids.has(id), "", `${where}: "id" must be a unique string (found ${JSON.stringify(t.id)})`);
      ids.add(id);
      const kind = t.kind as TaskKind;
      if (!ok(TASK_KINDS.includes(kind), "", `${where}: "kind" must be one of ${TASK_KINDS.join(", ")}`)) return;
      kinds[kind] = (kinds[kind] ?? 0) + 1;
      totalTasks++;
      const title = str(t.title).trim();
      ok(title.length >= 3 && title.length <= 100, "", `${where}: "title" must be 3 to 100 characters`);
      const mins = t.minutes;
      if (ok(typeof mins === "number" && Number.isInteger(mins) && mins >= MIN_TASK_MINUTES && mins <= MAX_TASK_MINUTES, "", `${where}: "minutes" must be a whole number from ${MIN_TASK_MINUTES} to ${MAX_TASK_MINUTES}`)) minutes += mins as number;
      if (t.why !== undefined) ok(typeof t.why === "string" && t.why.length <= 200, "", `${where}: "why" is one short line (200 characters at most)`);

      const ref = typeof t.ref === "string" ? t.ref : "";
      const entry = ref ? ctx.catalog[ref] : undefined;
      if (kind === "practice") {
        const spec = t.practice as Record<string, unknown> | undefined;
        if (ref) {
          const n = ref.match(/^practice:(\d+)$/)?.[1];
          const s = n ? ctx.practice[n] : undefined;
          ok(s, "", `${where}: "ref" ${ref} is not an existing practice session (use "practice:<number>" of one listed in the context, or give a "practice" spec instead)`);
          if (s) ok(s.state !== "Finished", "", `${where}: Practice ${n} is already finished`);
          ok(!spec, "", `${where}: give either a "ref" (an existing session) or a "practice" spec (a new one), not both`);
        } else if (ok(spec && typeof spec === "object", "", `${where}: a practice task needs a "ref" ("practice:<n>") or a "practice" spec {"track","count","timeBoxMinutes"}`)) {
          newSessions++;
          const track = (spec as Record<string, unknown>).track;
          const count = (spec as Record<string, unknown>).count;
          const box = (spec as Record<string, unknown>).timeBoxMinutes;
          if (ok(track === "dsa" || track === "mysql", "", `${where}: practice "track" must be "dsa" or "mysql"`)) {
            ok(typeof count === "number" && Number.isInteger(count) && count >= 1 && count <= SESSION_LIMITS[track as "dsa" | "mysql"], "", `${where}: practice "count" must be 1 to ${SESSION_LIMITS[track as "dsa" | "mysql"]}`);
          }
          ok(box === null || box === undefined || (typeof box === "number" && Number.isInteger(box) && box >= 5 && box <= 86400), "", `${where}: practice "timeBoxMinutes" must be null or whole minutes from 5 to 86400`);
        }
      } else {
        ok(!t.practice, "", `${where}: only a practice task has a "practice" spec`);
        if (kind !== "other") ok(t.href === undefined, "", `${where}: only an "other" task has an "href"`);
        if (kind === "other") {
          ok(!ref, "", `${where}: an "other" task has no "ref"`);
          if (t.href !== undefined) ok(typeof t.href === "string" && ctx.notes.includes(t.href), "", `${where}: "href" must be the link of one of the user's notes, exactly as listed in the context (found ${JSON.stringify(t.href)})`);
        }
        else if (ok(ref && entry, "", `${where}: "ref" ${JSON.stringify(ref)} is not an id the tracker knows. Use an id from the context file exactly as written`) && entry) {
          if (kind === "dsa") {
            ok(entry.kind === "problem", "", `${where}: a dsa task needs a problem id (p-lc<number>), got ${ref}`);
            ok(entry.status !== "DONE", "", `${where}: ${ref} is already solved. Plan something unsolved`);
          } else if (kind === "learn") {
            ok(entry.kind === "topic", "", `${where}: a learn task needs a topic id (r-... or t-...), got ${ref}`);
            ok(entry.status !== "DONE", "", `${where}: ${ref} is already Done. Learn something not yet done, or make it a revise task`);
          } else if (kind === "revise") {
            const learnedBefore = (seen.get(ref) ?? []).some((x) => x.kind === "learn" || x.kind === "dsa");
            ok(entry.status !== "TODO" || entry.revisit || learnedBefore, "", `${where}: ${ref} was never studied, so there is nothing to revise yet. Plan a learn task first (an earlier day), or pick something that has been studied`);
          }
        }
        if (ref) {
          const list = seen.get(ref) ?? [];
          ok(!list.some((x) => x.kind === kind), "", `${where}: ${ref} is planned twice as "${kind}". Each item once per kind`);
          list.push({ kind, date });
          seen.set(ref, list);
        }
      }
    });
    ok(minutes <= Math.round(budget * 1.1), `${date}: ${minutes} min fits ${budget}`, `${date}: ${minutes} minutes planned but the budget is ${budget} (${ctx.hoursPerDay} h). At most ${Math.round(budget * 1.1)}`);
    if (minutes > 0 || tasks.length > 0) ok(tasks.length <= 10, "", `${date}: ${tasks.length} tasks is too many for one day (10 at most)`);
    ok(date < ctx.today || minutes >= budget * 0.5, "", `${date}: only ${minutes} of ${budget} minutes planned. Use at least half the day's budget, or make it a day off`, "warn");
  });

  ok(newSessions <= MAX_NEW_SESSIONS, "", `The plan asks for ${newSessions} new practice sessions. At most ${MAX_NEW_SESSIONS} a week`);
  ok(totalTasks > 0, `${totalTasks} tasks`, "The plan has no tasks");
  ok(ctx.untouchedTopics === 0 || (kinds.learn ?? 0) > 0, "learning is planned", "The tracker has topics that were never started, but the plan has no learn task", "warn");
  ok(ctx.dueCount === 0 || (kinds.revise ?? 0) > 0, "revision is planned", `${ctx.dueCount} items are due for revision, but the plan has no revise task`, "warn");
  return out;
}
