// Server-only: reads the practice sessions from content/notes/practice/practice-<N>.md. A session is a
// note, DSA (a table of LeetCode problems, blind), MySQL (a table of query tasks with their tables
// and a reference answer) or LLD / HLD (design problems answered in the app and reviewed by Claude), and the whole folder is locked in the Notebook (lib/noteLock.ts): the
// Practice page is how a status changes. The pages and the Problems list read the notes live, so a
// session an LLM writes there shows up with no rebuild. The rules for writing one are in
// content/notes/practice/overview.md (the `practice` skill points to it).

import fs from "node:fs";
import path from "node:path";
import { parseSession, setCompleted, setRowCells, type DesignSession, type DsaSession, type PracticeStatus, type Session, type SqlSession } from "./practiceParse";
import { PROBLEMS, type ProblemDef } from "./problems";

// PRACTICE_NOTES_DIR points the app at another folder of session notes (the tests and checks of this app use it, so they never touch yours)
export const PRACTICE_DIR = process.env.PRACTICE_NOTES_DIR || path.join(process.cwd(), "content", "notes", "practice");

export function getSessions(): Session[] {
  if (!fs.existsSync(PRACTICE_DIR)) return [];
  const out: Session[] = [];
  for (const file of fs.readdirSync(PRACTICE_DIR).filter((f) => /\.md$/i.test(f) && !f.startsWith(".")).sort()) {
    let md: string;
    try {
      md = fs.readFileSync(path.join(PRACTICE_DIR, file), "utf8");
    } catch {
      continue;
    }
    const s = parseSession(file, md);
    if (!s || out.some((x) => x.n === s.n)) continue; // not a session, or a second file claiming the same number
    out.push(s);
  }
  return out.sort((a, b) => a.n - b.n);
}

export const dsaSessions = (sessions: Session[]) => sessions.filter((s): s is DsaSession => s.kind === "dsa");
export const sqlSessions = (sessions: Session[]) => sessions.filter((s): s is SqlSession => s.kind === "mysql");
export const designSessions = (sessions: Session[]) => sessions.filter((s): s is DesignSession => s.kind === "lld" || s.kind === "hld");
/** The sessions whose answers are kept in data/practice/answers-<n>.json and that Claude can review: every kind but DSA. */
export const answeredSessions = (sessions: Session[]) => sessions.filter((s): s is SqlSession | DesignSession => s.kind !== "dsa");

/** The number for the next session: past every practice-<n>.md file, including notes that are plain lists. */
export function nextSessionNumber(): number {
  const taken = fs.existsSync(PRACTICE_DIR)
    ? fs.readdirSync(PRACTICE_DIR).map((f) => Number(f.match(/^practice-(\d+)\.md$/i)?.[1])).filter(Boolean)
    : [];
  return Math.max(0, ...taken, ...getSessions().map((s) => s.n)) + 1;
}

type Done = { ok: true; session: Session } | { ok: false; error: string; code: number };

/** Writes a note then renames it into place, so the live note never shows half a file. */
function writeNote(file: string, next: string): string | null {
  try {
    const tmp = file + ".tmp";
    try {
      fs.writeFileSync(tmp, next, "utf8");
      fs.renameSync(tmp, file);
    } catch {
      fs.rmSync(tmp, { force: true });
      fs.writeFileSync(file, next, "utf8");
    }
    return null;
  } catch (e) {
    return String(e);
  }
}

/**
 * Marks the whole session completed (or reopens it): a "**Completed: day.**" line in its note. The rows stay as they
 * are, so what was never started is still Not started. Like a status change this bypasses the Notebook lock.
 */
export function markCompleted(n: number, completed: boolean): Done {
  const session = getSessions().find((s) => s.n === n);
  if (!session) return { ok: false, error: `Practice ${n} not found.`, code: 404 };
  const file = path.join(PRACTICE_DIR, session.file);
  const next = setCompleted(fs.readFileSync(file, "utf8"), completed ? (session.completedOn ?? new Date().toLocaleDateString("en-CA")) : null);
  const err = writeNote(file, next);
  if (err) return { ok: false, error: err, code: 500 };
  return { ok: true, session: parseSession(session.file, next) ?? session };
}

/**
 * Changes the Status of one row of a session note (and stamps its Start date and time the first time it is started).
 * The note is the one source of truth. The folder is locked for the Notebook's own editor (that goes through
 * /api/notes); this is the supported way to change a status, so it does not check the lock.
 */
export function updateRow(n: number, q: string, opts: { status?: PracticeStatus; start?: boolean }): Done {
  const session = getSessions().find((s) => s.n === n);
  if (!session) return { ok: false, error: `Practice ${n} not found.`, code: 404 };
  const row = session.items.find((p) => p.q.toUpperCase() === q.toUpperCase());
  if (!row) return { ok: false, error: `${q} is not in Practice ${n}.`, code: 404 };

  const file = path.join(PRACTICE_DIR, session.file);
  const md = fs.readFileSync(file, "utf8");
  const now = new Date();
  const patch: { status?: PracticeStatus; startDate?: string; startTime?: string } = {};
  if (opts.status) patch.status = opts.status;
  // starting (or moving to In progress) stamps the start date and time once, as you used to by hand
  if (opts.start === true || opts.status === "In progress") {
    if (!row.startDate) patch.startDate = now.toLocaleDateString("en-CA");
    if (!row.startTime) patch.startTime = now.toTimeString().slice(0, 5);
    if (!opts.status && row.status === "Not started") patch.status = "In progress";
  }
  if (opts.status === "Not started") {
    patch.startDate = "";
    patch.startTime = "";
  }
  const next = setRowCells(md, row.q, patch);
  if (next === null) return { ok: false, error: "The table in the practice note has no matching row or column.", code: 422 };

  const err = writeNote(file, next);
  if (err) return { ok: false, error: err, code: 500 };
  return { ok: true, session: parseSession(session.file, next) ?? session };
}

/** Removes a session's note (the only place it lives). Like a status change, this bypasses the Notebook lock on purpose. */
export function deleteSession(n: number): Done {
  const session = getSessions().find((s) => s.n === n);
  if (!session) return { ok: false, error: `Practice ${n} not found.`, code: 404 };
  try {
    fs.rmSync(path.join(PRACTICE_DIR, session.file), { force: true });
  } catch (e) {
    return { ok: false, error: String(e), code: 500 };
  }
  return { ok: true, session };
}

/** DSA problems that are not in the built-in Problems list, shaped like its entries so they show up there too. */
export function practiceExtras(sessions: Session[]): ProblemDef[] {
  const known = new Set(PROBLEMS.map((p) => p.lcNumber));
  const extras = new Map<number, ProblemDef>();
  for (const s of dsaSessions(sessions)) {
    for (const p of s.items) {
      if (!p.number || known.has(p.number) || extras.has(p.number)) continue;
      extras.set(p.number, {
        id: `p-lc${p.number}`,
        lcNumber: p.number,
        title: p.title,
        url: p.url || `https://leetcode.com/problems/${p.slug}/`,
        difficulty: p.level || "Medium",
        pattern: "Practice", // never the real pattern: a DSA session is blind
        group: `Practice ${s.n}`,
        mechanic: "",
        also: [],
        companies: "",
        order: 100000 + s.n * 100 + Number(p.q.replace(/\D/g, "") || 0),
      });
    }
  }
  return [...extras.values()];
}

/** LeetCode numbers of session problems still blind: not finished in their note. The Problems page hides their pattern until then (or until the session is marked completed). */
export function blindProblems(sessions: Session[]): number[] {
  const out = new Set<number>();
  for (const s of dsaSessions(sessions)) for (const p of s.items) if (!s.completedOn && p.number && (p.status === "Not started" || p.status === "In progress")) out.add(p.number);
  return [...out];
}

/** LeetCode number -> the sessions it appears in. */
export function practiceMembership(sessions: Session[]): Record<number, number[]> {
  const out: Record<number, number[]> = {};
  for (const s of dsaSessions(sessions)) for (const p of s.items) if (p.number) (out[p.number] ??= []).push(s.n);
  return out;
}
