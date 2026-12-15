// Server-only: what you wrote in a MySQL practice session, kept in data/practice/answers-<n>.json (git-ignored,
// like the rest of data/). Per task it holds the query as it stands now (`draft`) and every Run and Submit you
// made (`attempts`: the query, whether it matched, the message, any MySQL error, how long it took). The browser
// keeps nothing: the editor loads its text from here and saves back, so the answers survive a cleared browser,
// another browser, or another PC pointed at the same folder, and can be read afterwards to see how you got there.

import fs from "node:fs";
import path from "node:path";

export const ANSWERS_DIR = path.join(process.cwd(), "data", "practice");
/** The longest query the app accepts to run or to keep. */
export const MAX_SQL_CHARS = 20_000;
/** Attempts kept per task; past this the oldest go first. */
export const MAX_ATTEMPTS = 500;

export type Attempt = { at: string; action: "run" | "submit"; sql: string; ok: boolean | null; message: string; error: string | null; ms: number };
export type TaskAnswer = { draft: string; updatedAt: string; attempts: Attempt[] };
export type SessionAnswers = { session: number; tasks: Record<string, TaskAnswer> };

const file = (n: number, dir: string) => path.join(dir, `answers-${n}.json`);
const qKey = (q: string) => q.trim().toUpperCase();
const clip = (s: string) => (s.length > MAX_SQL_CHARS ? s.slice(0, MAX_SQL_CHARS) : s);

/** A stored task, whatever shape the file has: unknown fields dropped, wrong types turned into empty ones. */
function cleanTask(raw: unknown): TaskAnswer {
  const t = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const attempts = (Array.isArray(t.attempts) ? t.attempts : [])
    .filter((a): a is Record<string, unknown> => !!a && typeof a === "object" && typeof (a as Record<string, unknown>).sql === "string")
    .map((a) => ({
      at: typeof a.at === "string" ? a.at : "",
      action: a.action === "submit" ? ("submit" as const) : ("run" as const),
      sql: clip(a.sql as string),
      ok: typeof a.ok === "boolean" ? a.ok : null,
      message: typeof a.message === "string" ? a.message : "",
      error: typeof a.error === "string" ? a.error : null,
      ms: typeof a.ms === "number" && Number.isFinite(a.ms) ? a.ms : 0,
    }));
  return { draft: typeof t.draft === "string" ? clip(t.draft) : "", updatedAt: typeof t.updatedAt === "string" ? t.updatedAt : "", attempts };
}

/** The answers of one session. A missing file is an empty session; a file that is not valid JSON is set aside (never overwritten). */
export function readAnswers(n: number, dir = ANSWERS_DIR): SessionAnswers {
  const f = file(n, dir);
  let text: string;
  try {
    text = fs.readFileSync(f, "utf8");
  } catch {
    return { session: n, tasks: {} };
  }
  try {
    const raw = JSON.parse(text) as { tasks?: Record<string, unknown> };
    const tasks: Record<string, TaskAnswer> = {};
    if (raw && typeof raw === "object" && raw.tasks && typeof raw.tasks === "object") for (const [q, t] of Object.entries(raw.tasks)) tasks[qKey(q)] = cleanTask(t);
    return { session: n, tasks };
  } catch {
    try {
      fs.renameSync(f, path.join(dir, `answers-${n}.unreadable-${Date.now()}.json`));
    } catch {
      /* it stays where it is */
    }
    return { session: n, tasks: {} };
  }
}

function write(a: SessionAnswers, dir: string) {
  fs.mkdirSync(dir, { recursive: true });
  const f = file(a.session, dir);
  const tmp = f + ".tmp";
  try {
    fs.writeFileSync(tmp, JSON.stringify(a, null, 2), "utf8");
    fs.renameSync(tmp, f);
  } catch {
    fs.rmSync(tmp, { force: true });
    fs.writeFileSync(f, JSON.stringify(a, null, 2), "utf8");
  }
}

const task = (a: SessionAnswers, q: string): TaskAnswer => (a.tasks[qKey(q)] ??= { draft: "", updatedAt: "", attempts: [] });

/** The query text of every task that has one, for the editor to start from. */
export function drafts(n: number, dir = ANSWERS_DIR): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [q, t] of Object.entries(readAnswers(n, dir).tasks)) if (t.draft) out[q] = t.draft;
  return out;
}

/** Keeps the query as it stands in the editor. */
export function saveDraft(n: number, q: string, sql: string, dir = ANSWERS_DIR, now = new Date()) {
  const a = readAnswers(n, dir);
  const t = task(a, q);
  if (t.draft === sql) return;
  t.draft = clip(sql);
  t.updatedAt = now.toISOString();
  write(a, dir);
}

/** Adds one Run or Submit to the task. What was run is also the draft, so the two can never disagree. */
export function recordAttempt(n: number, q: string, at: Omit<Attempt, "at"> & { at?: string }, dir = ANSWERS_DIR, now = new Date()) {
  const a = readAnswers(n, dir);
  const t = task(a, q);
  const stamp = at.at ?? now.toISOString();
  t.attempts.push({ ...at, at: stamp, sql: clip(at.sql) });
  if (t.attempts.length > MAX_ATTEMPTS) t.attempts.splice(0, t.attempts.length - MAX_ATTEMPTS);
  t.draft = clip(at.sql);
  t.updatedAt = stamp;
  write(a, dir);
}

/**
 * Takes in queries an older version of the app kept in the browser. A task that already has a query here keeps it
 * (this file is the truth); only empty ones are filled. Returns every draft after the merge.
 */
export function importDrafts(n: number, old: Record<string, string>, dir = ANSWERS_DIR, now = new Date()): Record<string, string> {
  const a = readAnswers(n, dir);
  let changed = false;
  for (const [q, sql] of Object.entries(old)) {
    if (!sql.trim()) continue;
    const t = task(a, q);
    if (t.draft.trim()) continue;
    t.draft = clip(sql);
    t.updatedAt = now.toISOString();
    changed = true;
  }
  if (changed) write(a, dir);
  const out: Record<string, string> = {};
  for (const [q, t] of Object.entries(a.tasks)) if (t.draft) out[q] = t.draft;
  return out;
}

/** Removes a session's answers: they go with the session, as its note and databases do. */
export function deleteAnswers(n: number, dir = ANSWERS_DIR) {
  fs.rmSync(file(n, dir), { force: true });
}
