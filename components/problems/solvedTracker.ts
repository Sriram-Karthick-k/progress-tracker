"use client";

import { PROBLEMS } from "@/lib/problems/seed-data";

/**
 * Hands the problems of your solved ledger (lib/problems/leetcodeSolved.ts) to the tracker: the ones this app lists (the built-in problems and
 * the ones a practice session brought in) that are still To do or Attempted become Done, quietly. The ledger remembers when it first
 * handed each one over, and lib/progress/trackerBackfill.ts decides what is allowed after that: a handover wiped by another tab's older save
 * is repaired, a status you change by hand afterwards never is. The rest of the ledger only exists so the practice draw skips it.
 * `backfill` is the progress store's backfillDone. Returns how many problems changed; never throws.
 */
export async function applySolvedLedger(backfill: (ids: string[], handedAt?: Record<string, number>) => number | null): Promise<number> {
  try {
    const handover = ((await (await fetch("/api/leetcode/solved?handover=1", { cache: "no-store" })).json()) as { handover?: [number, number][] }).handover ?? [];
    if (!handover.length) return 0;
    const extras = await fetch("/api/practice", { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => (j.extras ?? []) as { id: string; lcNumber: number }[])
      .catch(() => []);
    const idOf = new Map<number, string>();
    for (const p of [...PROBLEMS, ...extras]) idOf.set(p.lcNumber, p.id);
    const wanted = handover.filter(([n]) => idOf.has(n));
    if (!wanted.length) return 0;
    const handedAt: Record<string, number> = {};
    for (const [n, at] of wanted) if (at > 0) handedAt[idOf.get(n)!] = at;
    const changed = backfill(wanted.map(([n]) => idOf.get(n)!), handedAt);
    if (changed === null) return 0; // the progress was not loaded yet: nothing was written, so nothing is handed over
    const first = wanted.filter(([, at]) => at === 0).map(([n]) => n);
    if (first.length) await fetch("/api/leetcode/solved", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tracked: first }) });
    return changed;
  } catch {
    return 0;
  }
}
