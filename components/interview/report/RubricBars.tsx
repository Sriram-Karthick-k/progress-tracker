"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { SCORE_MAX, type ScoredDimension } from "@/lib/interviewTypes";
import { scoreFill } from "./style";

/** One bar per rubric dimension, scored 1 to 5, with the comment and the quotes that back it under each. */
export function RubricBars({ dimensions }: { dimensions: ScoredDimension[] }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <ul className="space-y-4">
      {dimensions.map((d) => {
        const expanded = open === d.key;
        return (
          <li key={d.key}>
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-sm font-semibold text-white">{d.label}</span>
              <span className="shrink-0 text-xs font-bold tabular-nums text-slate-300">
                {d.score}
                <span className="font-medium text-slate-500"> / {SCORE_MAX}</span>
              </span>
            </div>
            <div className="mt-1.5 flex gap-1" role="img" aria-label={`${d.label}: ${d.score} out of ${SCORE_MAX}`}>
              {Array.from({ length: SCORE_MAX }, (_, i) => (
                <span key={i} className={`h-2 flex-1 rounded-full ${i < d.score ? scoreFill(d.score) : "bg-white/10"}`} />
              ))}
            </div>
            <p className="mt-2 text-sm leading-relaxed text-slate-300">{d.comment}</p>
            {d.evidence.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => setOpen(expanded ? null : d.key)}
                  aria-expanded={expanded}
                  className="mt-1.5 inline-flex min-h-[32px] items-center gap-1 rounded-md text-xs font-semibold text-indigo-300 hover:text-indigo-200"
                >
                  What I based this on ({d.evidence.length})
                  <ChevronDown size={14} className={`transition ${expanded ? "rotate-180" : ""}`} aria-hidden />
                </button>
                {expanded && (
                  <ul className="mt-1 space-y-1.5 border-l-2 border-white/10 pl-3">
                    {d.evidence.map((e, i) => (
                      <li key={i} className="text-sm text-slate-300">
                        <span className="mr-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Turn {e.k + 1}</span>
                        “{e.quote}”
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </li>
        );
      })}
    </ul>
  );
}
