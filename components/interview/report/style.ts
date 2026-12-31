// Colours and small formatters shared by the report widgets. Class names are written out in full so Tailwind finds
// them. Colour is never the only signal: every use also shows the label as text.

import type { AffectLabel, Verdict } from "@/lib/interview/interviewTypes";

export const EMOTION_STYLE: Record<AffectLabel, { name: string; chip: string; fill: string }> = {
  confident: { name: "Confident", chip: "border-emerald-400/30 bg-emerald-500/15 text-emerald-300", fill: "bg-emerald-400" },
  enthusiastic: { name: "Enthusiastic", chip: "border-sky-400/30 bg-sky-500/15 text-sky-300", fill: "bg-sky-400" },
  curious: { name: "Curious", chip: "border-indigo-400/30 bg-indigo-500/15 text-indigo-200", fill: "bg-indigo-400" },
  steady: { name: "Steady", chip: "border-slate-300/30 bg-slate-300/10 text-slate-200", fill: "bg-slate-300" },
  flat: { name: "Flat", chip: "border-slate-500/40 bg-slate-500/15 text-slate-300", fill: "bg-slate-500" },
  uncertain: { name: "Uncertain", chip: "border-amber-400/30 bg-amber-500/15 text-amber-300", fill: "bg-amber-400" },
  anxious: { name: "Anxious", chip: "border-orange-400/30 bg-orange-500/15 text-orange-300", fill: "bg-orange-400" },
  frustrated: { name: "Frustrated", chip: "border-rose-400/30 bg-rose-500/15 text-rose-300", fill: "bg-rose-400" },
  defensive: { name: "Defensive", chip: "border-violet-400/30 bg-violet-500/15 text-violet-300", fill: "bg-violet-400" },
};

export const VERDICT_STYLE: Record<Verdict, { chip: string; stroke: string }> = {
  "strong-hire": { chip: "border-emerald-400/30 bg-emerald-500/15 text-emerald-300", stroke: "stroke-emerald-400" },
  hire: { chip: "border-emerald-400/30 bg-emerald-500/15 text-emerald-300", stroke: "stroke-emerald-400" },
  "lean-hire": { chip: "border-sky-400/30 bg-sky-500/15 text-sky-300", stroke: "stroke-sky-400" },
  "lean-no-hire": { chip: "border-amber-400/30 bg-amber-500/15 text-amber-300", stroke: "stroke-amber-400" },
  "no-hire": { chip: "border-rose-400/30 bg-rose-500/15 text-rose-300", stroke: "stroke-rose-400" },
};

/** 5-point rubric score to a bar colour. */
export const scoreFill = (score: number) => (score >= 4 ? "bg-emerald-400" : score >= 3 ? "bg-sky-400" : score >= 2 ? "bg-amber-400" : "bg-rose-400");

/** Milliseconds on the round clock as m:ss. */
export function clock(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export const percent = (n: number) => `${Math.round(n * 100)}%`;
