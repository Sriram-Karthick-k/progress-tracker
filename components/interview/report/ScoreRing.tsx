"use client";

import { useEffect, useState } from "react";
import { CountUp } from "@/components/ui/CountUp";
import { VERDICT_LABEL, type Verdict } from "@/lib/interview/interviewTypes";
import { VERDICT_STYLE } from "./style";

/** The overall score as a ring, with the verdict beside or under it as a text chip. The ring draws itself in and the number counts up. */
export function ScoreRing({ score, verdict, size = 128, showVerdict = true }: { score: number; verdict: Verdict; size?: number; showVerdict?: boolean }) {
  const stroke = Math.max(8, Math.round(size / 13));
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const shown = Math.max(0, Math.min(100, score));
  const style = VERDICT_STYLE[verdict];
  const small = size < 80; // a small ring (a history card) has room for the number only; the words around it say the rest
  // start empty and fill on the next frame, so the stroke animates (Appearance > Motion: Off makes it instant)
  const [drawn, setDrawn] = useState(false);
  useEffect(() => {
    const f = requestAnimationFrame(() => setDrawn(true));
    return () => cancelAnimationFrame(f);
  }, []);
  return (
    <div className="flex flex-col items-center gap-2">
      <div className="relative" style={{ width: size, height: size }} role="img" aria-label={`Score ${shown} out of 100, ${VERDICT_LABEL[verdict]}`}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden>
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className="stroke-white/10" />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={c}
            strokeDashoffset={c * (1 - (drawn ? shown : 0) / 100)}
            className={`${style.stroke} transition-[stroke-dashoffset] duration-[900ms] ease-out`}
          />
        </svg>
        <div className="absolute inset-0 grid place-items-center text-center">
          <div>
            <div className="font-extrabold leading-none text-white" style={{ fontSize: size * (small ? 0.36 : 0.3) }}>
              <CountUp value={shown} />
            </div>
            {!small && <div className="mt-0.5 text-2xs uppercase tracking-wider text-slate-400">of 100</div>}
          </div>
        </div>
      </div>
      {showVerdict && <span className={`rounded-full border px-3 py-1 text-xs font-bold ${style.chip}`}>{VERDICT_LABEL[verdict]}</span>}
    </div>
  );
}
