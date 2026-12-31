"use client";

import { useMemo, useState } from "react";
import { markSpans } from "@/lib/interview/interviewLexicon";
import type { AffectLabel, Turn } from "@/lib/interview/interviewTypes";
import { EMOTION_STYLE, clock } from "./style";

type Filter = "all" | "me" | "interviewer";
const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "me", label: "Me" },
  { id: "interviewer", label: "Interviewer" },
];

/** The words of a round. Mine have the fillers and hedges marked, and the turns with an emotion estimate carry its label. */
export function TranscriptViewer({ turns, moods }: { turns: Turn[]; moods: Map<number, AffectLabel> }) {
  const [filter, setFilter] = useState<Filter>("all");
  const shown = useMemo(() => turns.filter((t) => filter === "all" || t.who === filter), [turns, filter]);
  if (!turns.length) return <p className="text-sm text-slate-400">Nothing was said in this round.</p>;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="group" aria-label="Whose words to show" className="inline-flex rounded-xl border border-white/10 bg-white/[0.03] p-1">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={filter === f.id}
              onClick={() => setFilter(f.id)}
              className={`min-h-[36px] rounded-lg px-3.5 text-sm font-semibold transition ${filter === f.id ? "bg-white/10 text-white" : "text-slate-400 hover:text-white"}`}
            >
              {f.label}
            </button>
          ))}
        </div>
        <p className="text-xs text-slate-400">
          <mark className="rounded bg-amber-400/20 px-1 text-amber-200">filler</mark> <mark className="ml-1 rounded bg-sky-400/20 px-1 text-sky-200">hedge</mark>
        </p>
      </div>

      <ol className="mt-4 space-y-3">
        {shown.map((t) => {
          const mine = t.who === "me";
          const mood = mine ? moods.get(t.k) : undefined;
          return (
            <li key={t.k} className={`rounded-xl border p-3.5 ${mine ? "border-indigo-400/20 bg-indigo-500/[0.06]" : "border-white/10 bg-white/[0.03]"}`}>
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
                <span className={`font-bold uppercase tracking-wide ${mine ? "text-indigo-200" : "text-slate-300"}`}>{mine ? "Me" : "Interviewer"}</span>
                <span className="tabular-nums text-slate-500">{clock(t.t0)}</span>
                {t.source === "typed" && <span className="text-slate-500">typed</span>}
                {mood && <span className={`rounded-full border px-2 py-0.5 text-2xs font-bold ${EMOTION_STYLE[mood].chip}`}>{EMOTION_STYLE[mood].name}</span>}
              </div>
              <p className="mt-1.5 whitespace-pre-wrap text-sm leading-relaxed text-slate-200">
                {mine
                  ? markSpans(t.text).map((p, i) =>
                      p.kind ? (
                        <mark key={i} className={`rounded px-0.5 ${p.kind === "filler" ? "bg-amber-400/20 text-amber-200" : "bg-sky-400/20 text-sky-200"}`}>
                          {p.text}
                        </mark>
                      ) : (
                        <span key={i}>{p.text}</span>
                      ),
                    )
                  : t.text}
              </p>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
