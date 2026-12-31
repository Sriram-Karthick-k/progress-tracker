"use client";

// The rounds of the interview as chips in the live room's top bar: done ones ticked, the current one lit, the rest dim.
// On a narrow screen it scrolls sideways instead of wrapping.

import { Check } from "lucide-react";
import { ROUND_LABEL, type RoundStatus, type RoundType } from "@/lib/interview/interviewTypes";

export type StepperRound = { i: number; type: RoundType; status: RoundStatus };

const PAST: RoundStatus[] = ["break", "done", "skipped"];

export function RoundStepper({ rounds, current }: { rounds: StepperRound[]; current: number }) {
  if (rounds.length < 2) return null;
  return (
    <ol className="flex max-w-full items-center gap-1 overflow-x-auto" aria-label="Rounds">
      {rounds.map((r) => {
        const past = PAST.includes(r.status);
        const here = r.i === current && !past;
        return (
          <li
            key={r.i}
            aria-current={here ? "step" : undefined}
            className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-2xs font-semibold ${
              here ? "border-indigo-400/50 bg-indigo-500/20 text-white" : past ? "border-emerald-400/25 bg-emerald-500/10 text-emerald-200" : "border-white/10 text-slate-500"
            } ${r.status === "skipped" ? "line-through" : ""}`}
          >
            {past && <Check size={12} aria-hidden />}
            <span className="sr-only">{`Round ${r.i + 1}: `}</span>
            {r.type === "final" ? "Final" : ROUND_LABEL[r.type]}
            <span className="sr-only">{past ? (r.status === "skipped" ? ", skipped" : ", finished") : here ? ", now" : ", still to come"}</span>
          </li>
        );
      })}
    </ol>
  );
}
