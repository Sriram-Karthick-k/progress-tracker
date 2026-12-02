// Server-only: reads the contests from content/notes/contest/contest-<N>.md. A contest is a note
// (just a problem table and an answer key, no statements), and the whole folder is locked in the
// Notebook (lib/noteLock.ts): the contest page is how a status changes. The page and the Problems
// list read the notes live, so a contest an LLM writes there shows up with no rebuild. The rules for
// writing one are in content/notes/contest/overview.md (the `contest` skill points to it).

import fs from "node:fs";
import path from "node:path";
import { parseContest, type Contest } from "./contestParse";
import { PROBLEMS, type ProblemDef } from "./problems";

export const CONTEST_DIR = path.join(process.cwd(), "content", "notes", "contest");

export function getContests(): Contest[] {
  if (!fs.existsSync(CONTEST_DIR)) return [];
  const out: Contest[] = [];
  for (const file of fs.readdirSync(CONTEST_DIR).filter((f) => /\.md$/i.test(f) && !f.startsWith(".")).sort()) {
    let md: string;
    try {
      md = fs.readFileSync(path.join(CONTEST_DIR, file), "utf8");
    } catch {
      continue;
    }
    const c = parseContest(file, md);
    if (!c || out.some((x) => x.n === c.n)) continue; // not a contest, or a second file claiming the same number
    out.push(c);
  }
  return out.sort((a, b) => a.n - b.n);
}

/** The number for the next contest: past every contest-<n>.md file, including notes that are plain lists. */
export function nextContestNumber(): number {
  const taken = fs.existsSync(CONTEST_DIR)
    ? fs.readdirSync(CONTEST_DIR).map((f) => Number(f.match(/^contest-(\d+)\.md$/i)?.[1])).filter(Boolean)
    : [];
  return Math.max(0, ...taken, ...getContests().map((c) => c.n)) + 1;
}

/** Contest problems that are not in the built-in Problems list, shaped like its entries so they show up there too. */
export function contestExtras(contests: Contest[]): ProblemDef[] {
  const known = new Set(PROBLEMS.map((p) => p.lcNumber));
  const extras = new Map<number, ProblemDef>();
  for (const c of contests) {
    for (const p of c.problems) {
      if (!p.number || known.has(p.number) || extras.has(p.number)) continue;
      extras.set(p.number, {
        id: `p-lc${p.number}`,
        lcNumber: p.number,
        title: p.title,
        url: p.url || `https://leetcode.com/problems/${p.slug}/`,
        difficulty: p.level || "Medium",
        pattern: "Contest", // never the real pattern: a contest is blind
        group: `Contest ${c.n}`,
        mechanic: "",
        also: [],
        companies: "",
        order: 100000 + c.n * 100 + Number(p.q.replace(/\D/g, "") || 0),
      });
    }
  }
  return [...extras.values()];
}

/** LeetCode numbers of contest problems still blind: not finished in their note. The Problems page hides their pattern until then. */
export function blindProblems(contests: Contest[]): number[] {
  const out = new Set<number>();
  for (const c of contests) for (const p of c.problems) if (p.number && (p.status === "Not started" || p.status === "In progress")) out.add(p.number);
  return [...out];
}

/** LeetCode number -> the contests it appears in. */
export function contestMembership(contests: Contest[]): Record<number, number[]> {
  const out: Record<number, number[]> = {};
  for (const c of contests) for (const p of c.problems) if (p.number) (out[p.number] ??= []).push(c.n);
  return out;
}
