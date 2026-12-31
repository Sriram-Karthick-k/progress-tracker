"use client";

import { useMemo } from "react";
import { liveMood } from "@/lib/interview/interviewLexicon";

/**
 * An optional, neutral chip under my captions: a cautious guess at how my last words sounded. It is only drawn when the
 * setting "reveal emotions" is "live" (default: after the interview), because watching a meter makes people self-conscious.
 */
export function LiveEmotionChip({ text, wpm }: { text: string; wpm?: number }) {
  const mood = useMemo(() => liveMood(text, { wpm }), [text, wpm]);
  if (!mood) return null;
  return (
    <p className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-2xs text-slate-300" aria-label={`A guess at how that sounded: ${mood}`}>
      <span className="text-slate-500">Sounds</span>
      <span className="font-semibold capitalize text-slate-100">{mood}</span>
      <span className="text-slate-500">(a guess)</span>
    </p>
  );
}
