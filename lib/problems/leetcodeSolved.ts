// The solved ledger: every LeetCode problem number the app knows you have solved, kept for good in data/leetcode-solved.json
// (local and git-ignored, like the saved draws).
//
// Why it exists: LeetCode's public profile shows only your last 20 accepted submissions, and the tracker only knows the problems
// on the Problems page, so a practice draw could hand you a problem you solved long ago. The ledger fills that gap from three sources:
//   import   the whole list, read once in your own logged-in browser (the Import panel on the Problems page, lib/problems/leetcodeImport.ts)
//   sync     every accepted submission the background LeetCode sync sees (it only ever sees the last 20, so it is remembered here)
//   swap     a problem you told a practice session you had already solved
// It only ever grows: nothing un-solves a problem.
//
// Server only. No relative imports: scripts/practice-tools.mjs loads this file straight with Node.

import fs from "node:fs";
import path from "node:path";

export type SolvedHow = "import" | "sync" | "swap";
/** `tracked`: when the app first handed this problem to the tracker (lib/progress/trackerBackfill.ts says what that allows afterwards). */
export type SolvedEntry = { at: number; how: SolvedHow; tracked?: number };
type LedgerFile = { updated: number; solved: Record<string, SolvedEntry> };

/** Where the ledger lives; LEETCODE_SOLVED_FILE lets the tests (and the script) point it elsewhere. */
export const solvedFile = () => process.env.LEETCODE_SOLVED_FILE || path.join(process.cwd(), "data", "leetcode-solved.json");

const HOWS: SolvedHow[] = ["import", "sync", "swap"];

function read(): LedgerFile {
  try {
    const j = JSON.parse(fs.readFileSync(solvedFile(), "utf8"));
    const solved: Record<string, SolvedEntry> = {};
    for (const [k, v] of Object.entries(j?.solved ?? {})) {
      const e = v as Partial<SolvedEntry> | null;
      if (/^\d+$/.test(k) && e && typeof e.at === "number" && HOWS.includes(e.how as SolvedHow)) solved[k] = { at: e.at, how: e.how as SolvedHow, ...(typeof e.tracked === "number" && e.tracked > 0 ? { tracked: e.tracked } : {}) }; // an old `true` flag proved nothing was kept: ignored
    }
    return { updated: typeof j?.updated === "number" ? j.updated : 0, solved };
  } catch {
    return { updated: 0, solved: {} };
  }
}

/** Every number in the ledger. */
export function solvedNumbers(): Set<number> {
  return new Set(Object.keys(read().solved).map(Number));
}

/** The ledger entry of one problem, or null. */
export function solvedEntry(n: number): SolvedEntry | null {
  return read().solved[String(n)] ?? null;
}

/**
 * Adds problem numbers (the ones already there keep their first source and date). Returns how many were new.
 * Written to a temporary file then renamed, so a crash never leaves half a ledger.
 */
export function addSolved(numbers: Iterable<number>, how: SolvedHow, at: number | ((n: number) => number) = Date.now()): { added: number; total: number } {
  const ledger = read();
  let added = 0;
  for (const n of numbers) {
    if (!Number.isInteger(n) || n < 1 || n > 99999 || ledger.solved[String(n)]) continue;
    ledger.solved[String(n)] = { at: typeof at === "function" ? at(n) : at, how };
    added++;
  }
  const total = Object.keys(ledger.solved).length;
  if (added) save(ledger);
  return { added, total };
}

function save(ledger: LedgerFile) {
  ledger.updated = Date.now();
  const file = solvedFile();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + ".tmp";
  try {
    fs.writeFileSync(tmp, JSON.stringify(ledger));
    fs.renameSync(tmp, file);
  } catch {
    fs.rmSync(tmp, { force: true });
    fs.writeFileSync(file, JSON.stringify(ledger));
  }
}

/** Every number of the ledger with the time it was first handed to the tracker (0: never). The app works out what still needs marking. */
export function handoverList(): [number, number][] {
  return Object.entries(read().solved).map(([k, e]) => [Number(k), e.tracked ?? 0]);
}

/** Records the time these problems were first handed to the tracker (the ones that have a time keep it). Returns how many changed. */
export function markTracked(numbers: Iterable<number>, at = Date.now()): number {
  const ledger = read();
  let changed = 0;
  for (const n of numbers) {
    const e = ledger.solved[String(n)];
    if (e && !e.tracked) {
      e.tracked = at;
      changed++;
    }
  }
  if (changed) save(ledger);
  return changed;
}

/** What the Import panel shows: how many problems, from where, and when the ledger last grew. */
export function ledgerSummary(): { total: number; updated: number; byHow: Record<SolvedHow, number> } {
  const { solved, updated } = read();
  const byHow: Record<SolvedHow, number> = { import: 0, sync: 0, swap: 0 };
  for (const e of Object.values(solved)) byHow[e.how]++;
  return { total: Object.keys(solved).length, updated, byHow };
}

/** The saved copy of LeetCode's whole problem list (the practice script keeps it for two weeks), or null. No network. */
export type CatalogueRow = { id: number; slug: string; title: string; level: "Easy" | "Medium" | "Hard"; paid: boolean; likes: number; tags: string[] };
export function readCatalogue(): CatalogueRow[] | null {
  try {
    const file = process.env.PRACTICE_CATALOGUE_FILE || path.join(process.cwd(), "data", "leetcode-catalogue.json");
    const j = JSON.parse(fs.readFileSync(file, "utf8"));
    return Array.isArray(j.problems) ? (j.problems as CatalogueRow[]) : null;
  } catch {
    return null;
  }
}
