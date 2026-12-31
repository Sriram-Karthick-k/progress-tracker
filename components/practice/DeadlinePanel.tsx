"use client";

import { useEffect, useState } from "react";
import { CalendarClock } from "lucide-react";
import { Card } from "@/components/ui";
import { dueAt, formatTimeBox } from "@/lib/practice/practiceParse";

const DAY = 86_400_000;

/** How a long time box (a weekly challenge) stands: days left, the due date, and the pace needed to finish. */
export function deadlineInfo(day: string | null, minutes: number, now = Date.now()) {
  const due = dueAt(day, minutes);
  if (!due) return null;
  const start = due.getTime() - minutes * 60_000;
  const left = due.getTime() - now;
  return {
    due,
    start,
    left,
    over: left < 0,
    daysLeft: Math.max(0, Math.ceil(left / DAY)),
    elapsed: Math.min(1, Math.max(0, (now - start) / (due.getTime() - start))),
  };
}

/** "5 days left", "due today", "overdue by 2 days": the short form used in lists. */
export function deadlineLabel(day: string | null, minutes: number, now = Date.now()): { text: string; tone: "ok" | "soon" | "over" } | null {
  const d = deadlineInfo(day, minutes, now);
  if (!d) return null;
  if (d.over) {
    const days = Math.max(1, Math.ceil(-d.left / DAY));
    return { text: `overdue by ${days} day${days === 1 ? "" : "s"}`, tone: "over" };
  }
  if (d.daysLeft <= 1) return { text: "due today", tone: "soon" };
  return { text: `${d.daysLeft} days left`, tone: d.daysLeft <= 2 ? "soon" : "ok" };
}

const dateText = (d: Date) => d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });

export function DeadlinePanel({ day, minutes, solved, total, finished, completed = false }: { day: string | null; minutes: number; solved: number; total: number; finished: number; completed?: boolean }) {
  const [now, setNow] = useState<number | null>(null); // set after mount, so the server and the browser never disagree on "now"
  useEffect(() => {
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);
  const info = now === null ? null : deadlineInfo(day, minutes, now);
  const remaining = total - finished;
  const perDay = info && !info.over && info.daysLeft > 0 ? Math.ceil((remaining / info.daysLeft) * 10) / 10 : null;
  const done = remaining === 0 || completed;
  const tone = done ? "text-emerald-400" : info?.over ? "text-rose-400" : info && info.daysLeft <= 2 ? "text-amber-300" : "text-white";

  return (
    <Card className="p-5">
      <div className="flex items-center gap-2 text-2xs font-bold uppercase tracking-wider text-slate-500">
        <CalendarClock size={14} /> Time box · {formatTimeBox(minutes)}
      </div>
      {info ? (
        <>
          <div className={`mt-2 text-center text-4xl font-bold tabular-nums tracking-tight ${tone}`}>
            {done ? "Done" : info.over ? "Overdue" : info.daysLeft <= 1 ? "Today" : info.daysLeft}
          </div>
          <div className="mt-1 text-center text-xs text-slate-500">
            {completed ? "marked as completed" : done ? "everything is finished" : info.over ? "past the due date" : info.daysLeft <= 1 ? "is the last day" : "days left"} · due {dateText(new Date(info.due.getTime() - 60_000))}
          </div>
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/10">
            <div className={`h-full rounded-full transition-[width] ${info.over ? "bg-rose-400" : info.elapsed > 0.8 ? "bg-amber-400" : "bg-indigo-400"}`} style={{ width: `${info.elapsed * 100}%` }} />
          </div>
          <div className="mt-3 text-center text-sm text-slate-400">
            {solved} of {total} solved
            {!done && perDay !== null && <span className="text-slate-500"> · about {perDay % 1 === 0 ? perDay : perDay.toFixed(1)} a day to finish</span>}
          </div>
        </>
      ) : (
        <div className="mt-3 text-sm text-slate-500">{day ? "Counting…" : "This session has no practice day, so there is no due date."}</div>
      )}
    </Card>
  );
}
