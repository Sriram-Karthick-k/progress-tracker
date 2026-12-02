"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { useProgress } from "@/components/ProgressProvider";
import type { Contest, ContestProblem, ContestStatus } from "@/lib/contestParse";
import type { Status } from "@/lib/status";

export const STATUS_STYLE: Record<ContestStatus, { pill: string; dot: string; fill: string; label: string }> = {
  Solved: { pill: "border-emerald-500/50 bg-emerald-500/10 text-emerald-300", dot: "bg-emerald-400", fill: "bg-emerald-500/25 border-emerald-500/60 text-emerald-200", label: "Solved" },
  "In progress": { pill: "border-sky-500/50 bg-sky-500/10 text-sky-300", dot: "bg-sky-400", fill: "bg-sky-500/20 border-sky-500/60 text-sky-200", label: "In progress" },
  Failed: { pill: "border-rose-500/50 bg-rose-500/10 text-rose-300", dot: "bg-rose-400", fill: "bg-rose-500/20 border-rose-500/60 text-rose-200", label: "Failed" },
  Skipped: { pill: "border-slate-500/50 bg-slate-500/10 text-slate-300", dot: "bg-slate-400", fill: "bg-slate-500/20 border-slate-500/50 text-slate-300", label: "Skipped" },
  "Not started": { pill: "border-white/10 bg-white/[0.03] text-slate-400", dot: "bg-slate-600", fill: "bg-white/[0.03] border-white/10 text-slate-400", label: "Not started" },
};

export const LEVEL_COLOR: Record<string, string> = { Easy: "#34d399", Medium: "#fbbf24", Hard: "#fb7185" };

export const appId = (p: ContestProblem) => (p.number ? `p-lc${p.number}` : "");
export const isFinished = (s: ContestStatus) => s === "Solved" || s === "Failed" || s === "Skipped";

/**
 * What the page shows for a problem. The note is the record: once it says Solved, Failed or
 * Skipped that stands (a timed contest that was failed stays failed even if you solve it later).
 * Otherwise a solve found on LeetCode (the app marks it Done) counts as Solved.
 */
export function effectiveStatus(p: ContestProblem, app: Status | undefined): ContestStatus {
  if (isFinished(p.status)) return p.status;
  if (app === "DONE") return "Solved";
  if (p.status === "In progress" || app === "ATTEMPTED" || app === "LEARNING") return "In progress";
  return "Not started";
}

export type Summary = { solved: number; finished: number; total: number; points: number; totalPoints: number; state: "Ready" | "In progress" | "Finished" };

export function summarize(c: Contest, appStatus: (id: string) => Status | undefined): Summary {
  let solved = 0;
  let finished = 0;
  let points = 0;
  let started = false;
  for (const p of c.problems) {
    const s = effectiveStatus(p, p.number ? appStatus(appId(p)) : undefined);
    if (s === "Solved") {
      solved++;
      points += p.points;
    }
    if (isFinished(s)) finished++;
    if (s !== "Not started") started = true;
  }
  const total = c.problems.length;
  return { solved, finished, total, points, totalPoints: c.totalPoints, state: finished === total ? "Finished" : started ? "In progress" : "Ready" };
}

/**
 * A problem you solved on LeetCode (the app marks it Done) while the note still says "Not started"
 * or "In progress": write Solved into the note, so the note and this page never disagree.
 * Runs once per problem and quietly does nothing on a read-only build.
 */
export function useRecordLeetCodeSolves(contests: Contest[]) {
  const { ready, get, map } = useProgress();
  const router = useRouter();
  const sent = useRef(new Set<string>());
  useEffect(() => {
    if (!ready) return;
    const todo: { contest: number; q: string }[] = [];
    for (const c of contests)
      for (const p of c.problems) {
        const key = `${c.n}:${p.q}`;
        if (!p.number || sent.current.has(key)) continue;
        if ((p.status === "Not started" || p.status === "In progress") && get(appId(p)).status === "DONE") {
          sent.current.add(key);
          todo.push({ contest: c.n, q: p.q });
        }
      }
    if (!todo.length) return;
    (async () => {
      let changed = false;
      for (const t of todo) {
        const r = await fetch("/api/contests", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...t, status: "Solved" }),
        }).catch(() => null);
        changed = changed || !!r?.ok;
      }
      if (changed) router.refresh();
    })();
  }, [ready, contests, get, map, router]);
}
