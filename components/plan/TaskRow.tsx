"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { CalendarDays, Check } from "lucide-react";
import { WEEKDAYS, addDays, minutesText, weekdayOf, type PlanTask, type TaskState } from "@/lib/planParse";
import { formatTimeBox } from "@/lib/practiceParse";
import { NewSessionButton } from "@/components/practice/NewSession";
import { KIND } from "./kinds";

/** The tick: filled when done, a ring with a dot when started, empty when not. Auto-ticked ones cannot be un-ticked here. */
function Tick({ st, onClick }: { st: TaskState; onClick: () => void }) {
  const locked = st.state === "done" && st.auto;
  const tone = st.state === "done" ? "border-emerald-400 bg-emerald-400 text-slate-950" : st.state === "doing" ? "border-sky-400 text-sky-300" : "border-slate-500 text-transparent hover:border-indigo-300";
  const title = locked ? "Done in your tracker" : st.state === "done" ? "Ticked by hand. Click to untick" : st.state === "doing" ? "Started. Click to tick it off" : "Click to tick it off";
  return (
    <button onClick={locked ? undefined : onClick} aria-label={title} title={title} aria-pressed={st.state === "done"} className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full border-2 transition ${tone} ${locked ? "cursor-default" : ""}`}>
      {st.state === "done" ? <Check size={12} strokeWidth={3.5} /> : st.state === "doing" ? <span className="h-1.5 w-1.5 rounded-full bg-sky-300" /> : null}
    </button>
  );
}

/** A small menu of the days a task can move to. */
function MoveMenu({ week, from, today, onMove }: { week: string; from: string; today: string; onMove: (date: string) => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", away);
    window.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", away);
      window.removeEventListener("keydown", esc);
    };
  }, [open]);
  return (
    <div ref={box} className="relative">
      <button onClick={() => setOpen((o) => !o)} aria-label="Move to another day" title="Move to another day" className="grid h-7 w-7 place-items-center rounded-md text-slate-500 transition hover:bg-white/[0.06] hover:text-slate-200">
        <CalendarDays size={14} />
      </button>
      {open && (
        <div className="absolute right-0 top-8 z-20 w-56 rounded-xl border border-white/10 bg-slate-900 p-2.5 shadow-2xl">
          <div className="mb-1.5 px-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-500">Move to</div>
          <div className="grid grid-cols-4 gap-1">
            {Array.from({ length: 7 }, (_, i) => addDays(week, i)).map((d) => {
              const gone = d < today;
              const same = d === from;
              return (
                <button
                  key={d}
                  disabled={gone || same}
                  onClick={() => {
                    setOpen(false);
                    onMove(d);
                  }}
                  className={`rounded-lg px-1 py-1.5 text-xs font-semibold transition ${same ? "bg-indigo-500/25 text-slate-100" : gone ? "cursor-not-allowed text-slate-700" : "text-slate-300 hover:bg-white/[0.08] hover:text-white"}`}
                >
                  {WEEKDAYS[weekdayOf(d)]}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

export function TaskRow({
  task,
  date,
  week,
  today,
  st,
  href,
  sub,
  nextSession,
  onTick,
  onMove,
  onSessionCreated,
}: {
  task: PlanTask;
  date: string;
  week: string;
  today: string;
  st: TaskState;
  href: string | null;
  sub: string | null;
  nextSession: number;
  onTick: () => void;
  onMove: (date: string) => void;
  onSessionCreated: (n: number) => void;
}) {
  const k = KIND[task.kind];
  const missed = date < today && st.state !== "done";
  const finished = st.state === "done";
  const needsSession = task.kind === "practice" && !task.ref && task.practice;
  const spec = task.practice;
  return (
    <div className={`group flex items-start gap-3 rounded-xl px-2 py-2 transition hover:bg-white/[0.03] ${missed ? "bg-rose-500/[0.04]" : ""}`}>
      <Tick st={st} onClick={onTick} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className={`shrink-0 rounded-md border px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${k.chip}`}>{k.label}</span>
          {href ? (
            <Link href={href} className={`min-w-0 text-sm font-medium transition hover:text-indigo-300 ${finished ? "text-slate-500 line-through decoration-slate-600" : "text-slate-100"}`}>
              {task.title}
            </Link>
          ) : (
            <span className={`min-w-0 text-sm font-medium ${finished ? "text-slate-500 line-through decoration-slate-600" : "text-slate-100"}`}>{task.title}</span>
          )}
          {missed && <span className="rounded-md bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-rose-500">missed</span>}
        </div>
        {(task.why || sub || needsSession) && (
          <div className="mt-0.5 text-xs leading-relaxed text-slate-500">
            {[sub, task.why].filter(Boolean).join(" · ")}
            {needsSession && spec && (
              <span className="text-slate-400">
                {task.why || sub ? " · " : ""}
                {spec.track === "dsa" ? "DSA" : "MySQL"}, {spec.count} {spec.track === "dsa" ? "problems" : "tasks"}
                {spec.timeBoxMinutes ? `, time box ${formatTimeBox(spec.timeBoxMinutes)}` : ""}
              </span>
            )}
          </div>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        {needsSession && spec && !finished && <NewSessionButton next={nextSession} preset={spec} compact onCreated={onSessionCreated} />}
        <span className="w-12 text-right text-xs tabular-nums text-slate-500">{minutesText(task.minutes)}</span>
        {!finished && <MoveMenu week={week} from={date} today={today} onMove={onMove} />}
        {finished && <span className="w-7" />}
      </div>
    </div>
  );
}
