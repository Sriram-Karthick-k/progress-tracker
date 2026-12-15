"use client";

import { useState } from "react";
import { Undo2 } from "lucide-react";
import { AFFECT_LABELS, type AffectLabel, type EmotionMoment, type PublicRound } from "@/lib/interviewTypes";
import { EMOTION_STYLE, clock, percent } from "./style";

type Props = {
  moments: EmotionMoment[];
  rounds: PublicRound[];
  /** Send my correction. `null` takes it back. Omit on a phone or a read-only build: the menu is then not shown. */
  onOverride?: (round: number, k: number, label: AffectLabel | null) => Promise<string | null>;
};

/** The moments where how I came across mattered: when, the label, my own words, what was going on, and a tip. */
export function MomentsList({ moments, rounds, onOverride }: Props) {
  const [picking, setPicking] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!moments.length) return <p className="text-sm text-slate-400">Nothing stood out enough to point at.</p>;

  async function choose(m: EmotionMoment, label: AffectLabel | null) {
    if (!onOverride) return;
    const id = `${m.round}:${m.k}`;
    setBusy(id);
    setError(null);
    const problem = await onOverride(m.round, m.k, label);
    setBusy(null);
    if (problem) setError(problem);
    else setPicking(null);
  }

  return (
    <div>
      <ul className="space-y-3">
        {moments.map((m) => {
          const id = `${m.round}:${m.k}`;
          const round = rounds.find((r) => r.i === m.round);
          const turn = round?.turns.find((t) => t.k === m.k);
          const sample = round?.affect.find((a) => a.k === m.k);
          const corrected = !!sample?.override;
          const style = EMOTION_STYLE[m.label];
          return (
            <li key={id} className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
                <span className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${style.chip}`}>{style.name}</span>
                <span className="text-xs text-slate-400">
                  {rounds.length > 1 && round ? `Round ${round.i + 1} · ` : ""}
                  {turn ? clock(turn.t0) : `turn ${m.k + 1}`}
                  {sample && !corrected ? ` · ${percent(sample.certainty)} sure` : ""}
                  {corrected ? " · corrected by you" : ""}
                </span>
              </div>
              <blockquote className="mt-2.5 border-l-2 border-white/15 pl-3 text-sm italic text-slate-200">“{m.quote}”</blockquote>
              {m.context && <p className="mt-2 text-sm text-slate-400">{m.context}</p>}
              <p className="mt-2 text-sm text-slate-200">
                <span className="font-semibold text-white">Next time: </span>
                {m.tip}
              </p>

              {onOverride && (
                <div className="mt-3">
                  {picking === id ? (
                    <div>
                      <p className="mb-1.5 text-xs text-slate-400">How did it sound to you?</p>
                      <div className="flex flex-wrap gap-1.5">
                        {AFFECT_LABELS.map((l) => (
                          <button
                            key={l}
                            type="button"
                            disabled={busy === id}
                            onClick={() => void choose(m, l)}
                            className={`min-h-[36px] rounded-full border px-3 text-xs font-semibold transition hover:brightness-125 disabled:opacity-50 ${EMOTION_STYLE[l].chip} ${l === m.label ? "ring-1 ring-white/40" : ""}`}
                          >
                            {EMOTION_STYLE[l].name}
                          </button>
                        ))}
                        <button type="button" onClick={() => setPicking(null)} className="min-h-[36px] rounded-full px-3 text-xs font-semibold text-slate-400 hover:text-white">
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : corrected ? (
                    <button type="button" disabled={busy === id} onClick={() => void choose(m, null)} className="inline-flex min-h-[36px] items-center gap-1.5 text-xs font-semibold text-indigo-300 hover:text-indigo-200 disabled:opacity-50">
                      <Undo2 size={14} aria-hidden /> Back to the estimate ({EMOTION_STYLE[sample!.label].name})
                    </button>
                  ) : (
                    <button type="button" onClick={() => setPicking(id)} className="min-h-[36px] text-xs font-semibold text-slate-400 underline-offset-2 hover:text-white hover:underline">
                      Not right?
                    </button>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {error && (
        <p role="alert" className="mt-3 rounded-lg border border-rose-400/30 bg-rose-500/10 p-3 text-xs text-rose-200">
          {error}
        </p>
      )}
      <p className="mt-3 text-xs text-slate-500">These are estimates, and you know how it felt.</p>
    </div>
  );
}
