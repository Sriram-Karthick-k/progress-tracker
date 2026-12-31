"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { useProgress } from "@/components/progress/ProgressProvider";
import type { PracticeItem, PracticeStatus, Session } from "@/lib/practice/practiceParse";
import type { Status } from "@/lib/progress/status";

export const STATUS_STYLE: Record<PracticeStatus, { pill: string; dot: string; fill: string; label: string }> = {
  Solved: { pill: "border-emerald-500/50 bg-emerald-500/10 text-emerald-300", dot: "bg-emerald-400", fill: "bg-emerald-500/25 border-emerald-500/60 text-emerald-200", label: "Solved" },
  "In progress": { pill: "border-sky-500/50 bg-sky-500/10 text-sky-300", dot: "bg-sky-400", fill: "bg-sky-500/20 border-sky-500/60 text-sky-200", label: "In progress" },
  Failed: { pill: "border-rose-500/50 bg-rose-500/10 text-rose-300", dot: "bg-rose-400", fill: "bg-rose-500/20 border-rose-500/60 text-rose-200", label: "Failed" },
  Skipped: { pill: "border-slate-500/50 bg-slate-500/10 text-slate-300", dot: "bg-slate-400", fill: "bg-slate-500/20 border-slate-500/50 text-slate-300", label: "Skipped" },
  "Not started": { pill: "border-white/10 bg-white/[0.03] text-slate-400", dot: "bg-slate-600", fill: "bg-white/[0.03] border-white/10 text-slate-400", label: "Not started" },
};

// theme variables, not hex: on a light theme the same three shades turn darker, so a level is readable on a pale card
export const LEVEL_COLOR: Record<string, string> = { Easy: "rgb(var(--c-emerald-400))", Medium: "rgb(var(--c-amber-400))", Hard: "rgb(var(--c-rose-400))" };

/** The LeetCode number of a DSA problem (a MySQL task has none). */
export const numberOf = (p: PracticeItem): number | null => ("number" in p ? p.number : null);
/** The tracker id of a DSA problem, or "" when it is not one. */
export const appId = (p: PracticeItem) => {
  const n = numberOf(p);
  return n ? `p-lc${n}` : "";
};
export const isFinished = (s: PracticeStatus) => s === "Solved" || s === "Failed" || s === "Skipped";

/**
 * What the page shows for an item. The note is the record: once it says Solved, Failed or
 * Skipped that stands (a timed session that was failed stays failed even if you solve it later).
 * Otherwise a solve found on LeetCode (the app marks it Done) counts as Solved.
 */
export function effectiveStatus(p: PracticeItem, app: Status | undefined): PracticeStatus {
  if (isFinished(p.status)) return p.status;
  if ("solvedBefore" in p && p.solvedBefore) app = undefined; // solved before this session: the tracker's Done is not a solve of it
  if (app === "DONE") return "Solved";
  if (p.status === "In progress" || app === "ATTEMPTED" || app === "LEARNING") return "In progress";
  return "Not started";
}

export type Summary = { solved: number; finished: number; total: number; points: number; totalPoints: number; state: "Ready" | "In progress" | "Finished" | "Completed" };

export function summarize(s: Session, appStatus: (id: string) => Status | undefined): Summary {
  let solved = 0;
  let finished = 0;
  let points = 0;
  let started = false;
  for (const p of s.items) {
    const st = effectiveStatus(p, numberOf(p) ? appStatus(appId(p)) : undefined);
    if (st === "Solved") {
      solved++;
      points += p.points;
    }
    if (isFinished(st)) finished++;
    if (st !== "Not started") started = true;
  }
  const total = s.items.length;
  // "Completed" is your call on the whole session (its items stay as they are); "Finished" is every item done
  const state = s.completedOn ? "Completed" : finished === total ? "Finished" : started ? "In progress" : "Ready";
  return { solved, finished, total, points, totalPoints: s.totalPoints, state };
}

/**
 * A DSA problem you solved on LeetCode (the app marks it Done) while the note still says "Not started"
 * or "In progress": write Solved into the note, so the note and this page never disagree.
 * Runs once per problem and quietly does nothing on a read-only build.
 */
export function useRecordLeetCodeSolves(sessions: Session[]) {
  const { ready, get, map } = useProgress();
  const router = useRouter();
  const sent = useRef(new Set<string>());
  useEffect(() => {
    if (!ready) return;
    const todo: { session: number; q: string }[] = [];
    for (const s of sessions) {
      if (s.kind !== "dsa") continue;
      for (const p of s.items) {
        const key = `${s.n}:${p.q}`;
        if (!p.number || p.solvedBefore || sent.current.has(key)) continue;
        if ((p.status === "Not started" || p.status === "In progress") && get(appId(p)).status === "DONE") {
          sent.current.add(key);
          todo.push({ session: s.n, q: p.q });
        }
      }
    }
    if (!todo.length) return;
    (async () => {
      let changed = false;
      for (const t of todo) {
        const r = await fetch("/api/practice", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...t, status: "Solved" }),
        }).catch(() => null);
        changed = changed || !!r?.ok;
      }
      if (changed) router.refresh();
    })();
  }, [ready, sessions, get, map, router]);
}
