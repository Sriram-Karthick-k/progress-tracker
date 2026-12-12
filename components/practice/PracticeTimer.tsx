"use client";

import { useEffect, useState } from "react";
import { Pause, Play, RotateCcw, Timer } from "lucide-react";
import { Card } from "@/components/ui";

type TimerState = { state: "idle" | "running" | "paused"; startedAt: number; base: number };
const IDLE: TimerState = { state: "idle", startedAt: 0, base: 0 };

function fmt(ms: number) {
  const s = Math.floor(Math.abs(ms) / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(sec).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

// A stopwatch against the session's time box. It is only a convenience in this browser (it is not
// written to the note), and it keeps running if you close the tab.
export function PracticeTimer({ n, minutes }: { n: number; minutes: number | null }) {
  const key = `practice.timer.${n}`;
  const [t, setT] = useState<TimerState>(IDLE);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    try {
      setT({ ...IDLE, ...JSON.parse(localStorage.getItem(key) || "{}") });
    } catch {
      /* no storage: the timer just starts fresh */
    }
  }, [key]);
  useEffect(() => {
    if (t.state !== "running") return;
    const id = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [t.state]);

  const save = (next: TimerState) => {
    setT(next);
    setNow(Date.now());
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      /* ignore */
    }
  };
  const elapsed = t.base + (t.state === "running" ? Math.max(0, now - t.startedAt) : 0);
  const box = (minutes ?? 0) * 60_000;
  const left = box - elapsed;
  const over = box > 0 && left < 0;
  const frac = box > 0 ? Math.min(1, elapsed / box) : 0;
  const tone = over ? "text-rose-400" : box > 0 && left < box * 0.2 ? "text-amber-300" : "text-white";
  const btn = "inline-flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-semibold transition";

  return (
    <Card className="p-5">
      <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-slate-500">
        <Timer size={14} /> Timer {minutes ? `· ${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, "0")}m box` : ""}
      </div>
      <div className={`mt-2 text-center text-5xl font-bold tabular-nums tracking-tight ${tone}`} aria-live="off">
        {box > 0 ? (over ? "+" : "") + fmt(left) : fmt(elapsed)}
      </div>
      <div className="mt-1 text-center text-xs text-slate-500">{box > 0 ? (over ? "over the time box" : "left") : "elapsed"} · {fmt(elapsed)} used</div>
      {box > 0 && (
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/10">
          <div className={`h-full rounded-full transition-[width] ${over ? "bg-rose-400" : frac > 0.8 ? "bg-amber-400" : "bg-indigo-400"}`} style={{ width: `${frac * 100}%` }} />
        </div>
      )}
      <div className="mt-4 flex gap-2">
        {t.state === "running" ? (
          <button onClick={() => save({ state: "paused", startedAt: 0, base: elapsed })} className={`${btn} flex-1 border-white/10 text-slate-200 hover:border-white/25`}>
            <Pause size={15} /> Pause
          </button>
        ) : (
          <button onClick={() => save({ state: "running", startedAt: Date.now(), base: t.base })} className={`${btn} flex-1 border-transparent bg-indigo-500 text-onaccent hover:bg-indigo-400`}>
            <Play size={15} /> {t.state === "paused" ? "Resume" : "Start timer"}
          </button>
        )}
        {t.state !== "idle" && (
          <button onClick={() => save(IDLE)} className={`${btn} border-white/10 text-slate-400 hover:border-white/25 hover:text-white`} title="Reset the timer" aria-label="Reset the timer">
            <RotateCcw size={15} />
          </button>
        )}
      </div>
    </Card>
  );
}
