// Server-only: what you wrote in a MySQL, LLD or HLD practice session, kept in data/practice/answers-<n>.json
// (git-ignored, like the rest of data/). Per task it holds your work as it stands now (`draft`: the query, or the
// notes and class sketch of a design; `scene`: the whiteboard of an HLD task), every Run and Submit you made
// (`attempts`: the query, whether it matched, the message, any MySQL error, how long it took) and the reviews Claude
// gave your approach (`reviews`). The browser keeps nothing: the editor loads its text from here and saves back, so
// the answers survive a cleared browser, another browser, or another PC pointed at the same folder, and can be read
// afterwards to see how you got there.

import fs from "node:fs";
import path from "node:path";

// PRACTICE_ANSWERS_DIR points the app at another folder of answers (see PRACTICE_NOTES_DIR in lib/practice/practice.ts)
export const ANSWERS_DIR = process.env.PRACTICE_ANSWERS_DIR || path.join(process.cwd(), "data", "practice");
/** The longest query the app accepts to run or to keep. */
export const MAX_SQL_CHARS = 20_000;
/** Attempts kept per task; past this the oldest go first. */
export const MAX_ATTEMPTS = 500;
/** The longest notes and class sketch of a design task. */
export const MAX_TEXT_CHARS = 60_000;
/** The longest whiteboard (an Excalidraw scene as JSON) of an HLD task. */
export const MAX_SCENE_CHARS = 3_000_000;
/** Reviews kept per task; past this the oldest go first. */
export const MAX_REVIEWS = 30;

export type Attempt = { at: string; action: "run" | "submit"; sql: string; ok: boolean | null; message: string; error: string | null; ms: number };
export const REVIEW_VERDICTS = ["on-track", "gaps", "off-track"] as const;
export type ReviewVerdict = (typeof REVIEW_VERDICTS)[number];
/** What Claude said about the approach: how it stands, what works, what to fix, and one next step. */
export type Review = { at: string; question: string; verdict: ReviewVerdict; summary: string; good: string[]; issues: string[]; next: string };
export type TaskAnswer = { draft: string; scene: string; updatedAt: string; attempts: Attempt[]; reviews: Review[] };
export type SessionAnswers = { session: number; tasks: Record<string, TaskAnswer> };

const file = (n: number, dir: string) => path.join(dir, `answers-${n}.json`);
const qKey = (q: string) => q.trim().toUpperCase();
const clip = (s: string, max = MAX_SQL_CHARS) => (s.length > max ? s.slice(0, max) : s);
const texts = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

function cleanReview(raw: unknown): Review | null {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  if (!REVIEW_VERDICTS.includes(r.verdict as ReviewVerdict) || typeof r.summary !== "string") return null;
  return {
    at: typeof r.at === "string" ? r.at : "",
    question: typeof r.question === "string" ? r.question : "",
    verdict: r.verdict as ReviewVerdict,
    summary: r.summary,
    good: texts(r.good),
    issues: texts(r.issues),
    next: typeof r.next === "string" ? r.next : "",
  };
}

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
  const reviews = (Array.isArray(t.reviews) ? t.reviews : []).map(cleanReview).filter((r): r is Review => !!r);
  return {
    draft: typeof t.draft === "string" ? clip(t.draft, MAX_TEXT_CHARS) : "",
    scene: typeof t.scene === "string" && t.scene.length <= MAX_SCENE_CHARS ? t.scene : "",
    updatedAt: typeof t.updatedAt === "string" ? t.updatedAt : "",
    attempts,
    reviews,
  };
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

const task = (a: SessionAnswers, q: string): TaskAnswer => (a.tasks[qKey(q)] ??= { draft: "", scene: "", updatedAt: "", attempts: [], reviews: [] });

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

/** The notes, class sketch and whiteboard of every design task that has any, for the editors to start from. */
export function works(n: number, dir = ANSWERS_DIR): Record<string, { text: string; scene: string }> {
  const out: Record<string, { text: string; scene: string }> = {};
  for (const [q, t] of Object.entries(readAnswers(n, dir).tasks)) if (t.draft || t.scene) out[q] = { text: t.draft, scene: t.scene };
  return out;
}

/** Keeps a design task as it stands: the notes (and class sketch), and for an HLD task the whiteboard too (left alone when `scene` is undefined). */
export function saveWork(n: number, q: string, work: { text: string; scene?: string }, dir = ANSWERS_DIR, now = new Date()) {
  const a = readAnswers(n, dir);
  const t = task(a, q);
  const text = clip(work.text, MAX_TEXT_CHARS);
  const scene = work.scene === undefined ? t.scene : work.scene;
  if (t.draft === text && t.scene === scene) return;
  t.draft = text;
  t.scene = scene;
  t.updatedAt = now.toISOString();
  write(a, dir);
}

/** The reviews of every task that has any, oldest first. */
export function reviewsOf(n: number, dir = ANSWERS_DIR): Record<string, Review[]> {
  const out: Record<string, Review[]> = {};
  for (const [q, t] of Object.entries(readAnswers(n, dir).tasks)) if (t.reviews.length) out[q] = t.reviews;
  return out;
}

/** Adds what Claude said about the approach. Reviews are kept in order, the oldest dropped past MAX_REVIEWS. Returns them all. */
export function addReview(n: number, q: string, review: Omit<Review, "at"> & { at?: string }, dir = ANSWERS_DIR, now = new Date()): Review[] {
  const a = readAnswers(n, dir);
  const t = task(a, q);
  t.reviews.push({ ...review, at: review.at ?? now.toISOString() });
  if (t.reviews.length > MAX_REVIEWS) t.reviews.splice(0, t.reviews.length - MAX_REVIEWS);
  write(a, dir);
  return t.reviews;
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
