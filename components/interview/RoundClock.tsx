"use client";

import { Timer } from "lucide-react";

const fmt = (sec: number) => `${String(Math.floor(sec / 60)).padStart(2, "0")}:${String(sec % 60).padStart(2, "0")}`;

/** "32:10 left". Amber for the last five minutes, red once the time is up. */
export function RoundClock({ leftSec, over, running }: { leftSec: number; over: boolean; running: boolean }) {
  const tone = over ? "text-rose-300" : leftSec <= 300 ? "text-amber-300" : "text-slate-200";
  return (
    <div className={`flex items-center gap-2 text-sm font-semibold tabular-nums ${tone}`} role="timer" aria-label={over ? "Time is up" : `${fmt(leftSec)} left`}>
      <Timer size={16} aria-hidden />
      <span>{over ? "Time is up" : `${fmt(leftSec)} left`}</span>
      {!running && !over && <span className="rounded bg-white/[0.06] px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">paused</span>}
    </div>
  );
}
