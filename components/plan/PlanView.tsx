"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarDays, ChevronLeft, ChevronRight, Sparkles, Trash2 } from "lucide-react";
import { Card } from "@/components/ui";
import { Ring } from "@/components/Ring";
import { useProgress } from "@/components/ProgressProvider";
import { summarize } from "@/components/practice/shared";
import { resolveItem } from "@/lib/study";
import type { PlanSettings } from "@/lib/plan";
import type { Session } from "@/lib/practiceParse";
import { WEEKDAYS, addDays, dayMinutes, minutesText, mondayOf, shortDate, taskState, weekLabel, weekdayOf, type Plan, type PlanDay, type PlanTask, type PracticeState, type TaskKind } from "@/lib/planParse";
import { KIND } from "./kinds";
import { PlanButton } from "./PlanDialog";
import { TaskRow } from "./TaskRow";

type Props = { week: string; plan: Plan | null; today: string; weeks: string[]; sessions: Session[]; next: number; settings: PlanSettings };

export function PlanView({ week, plan: initial, today, weeks, sessions, next, settings }: Props) {
  const router = useRouter();
  const { get, ready } = useProgress();
  const [plan, setPlan] = useState<Plan | null>(initial);
  const [error, setError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  useEffect(() => setPlan(initial), [initial]);
  useEffect(() => {
    if (!confirmDelete) return;
    const t = window.setTimeout(() => setConfirmDelete(false), 4000);
    return () => window.clearTimeout(t);
  }, [confirmDelete]);

  const thisWeek = mondayOf(today);
  const appStatus = (id: string) => get(id).status;
  const practiceState = (ref: string): PracticeState | null => {
    const s = sessions.find((x) => `practice:${x.n}` === ref);
    if (!s) return null;
    const state = summarize(s, appStatus).state;
    return state === "Completed" ? "Finished" : state; // a completed session counts as done in the plan
  };
  const stateOf = (t: PlanTask, date: string) => {
    if (!ready) return t.done ? { state: "done" as const, auto: false } : { state: "todo" as const, auto: false };
    const p = t.ref && !t.ref.startsWith("practice:") ? get(t.ref) : null;
    return taskState(t, date, p ? { status: p.status, touched: p.touched ?? null, revisit: p.revisit } : null, t.ref?.startsWith("practice:") ? practiceState(t.ref) : null);
  };
  const linkOf = (t: PlanTask): { href: string | null; sub: string | null } => {
    if (t.ref?.startsWith("practice:")) return { href: `/practice/${t.ref.slice(9)}`, sub: null };
    if (t.ref) {
      const it = resolveItem(t.ref);
      return { href: it?.href ?? null, sub: it?.sub ?? null };
    }
    return { href: t.href ?? null, sub: null };
  };

  const rows = plan ? plan.days.map((d) => ({ d, tasks: d.tasks.map((t) => ({ t, st: stateOf(t, d.date), ...linkOf(t) })) })) : [];
  const all = rows.flatMap((r) => r.tasks);
  const doneCount = all.filter((x) => x.st.state === "done").length;
  const totalMin = all.reduce((n, x) => n + x.t.minutes, 0);
  const doneMin = all.filter((x) => x.st.state === "done").reduce((n, x) => n + x.t.minutes, 0);
  const pct = all.length ? Math.round((doneCount / all.length) * 100) : 0;
  const mix = (Object.keys(KIND) as TaskKind[]).map((k) => ({ k, n: all.filter((x) => x.t.kind === k).length })).filter((x) => x.n);

  async function patch(body: Record<string, unknown>) {
    setError("");
    const r = await fetch("/api/plan", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ week, ...body }) }).catch(() => null);
    const d = await r?.json().catch(() => ({}));
    if (!r?.ok) return setError(d?.error || "Could not save that change.");
    setPlan(d.plan);
  }
  async function remove() {
    const r = await fetch("/api/plan", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ week }) }).catch(() => null);
    if (r?.ok) {
      setPlan(null);
      setConfirmDelete(false);
      router.refresh();
    } else setError("Could not delete the plan.");
  }

  // open on today when looking at the current week
  const todayRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (week === thisWeek && plan) todayRef.current?.scrollIntoView({ block: "start", behavior: "auto" });
  }, [week, thisWeek, !!plan]); // eslint-disable-line react-hooks/exhaustive-deps

  const prev = addDays(week, -7);
  const nextW = addDays(week, 7);
  const navLink = (w: string) => (w === thisWeek ? "/plan" : `/plan?week=${w}`);

  return (
    <div className="px-4 py-6 sm:px-6 lg:px-10 lg:py-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">Weekly Plan</h1>
          <p className="mt-1 text-sm text-slate-400">Claude plans what to learn, revise and practise from what you have studied. Tasks tick themselves as you work.</p>
        </div>
        <PlanButton key={week} week={week} today={today} settings={settings} planned={weeks} />
      </div>

      <div className="mb-5 flex flex-wrap items-center gap-2">
        <Link href={navLink(prev)} aria-label="Previous week" className="grid h-9 w-9 place-items-center rounded-lg border border-white/10 text-slate-300 transition hover:border-white/25 hover:text-white">
          <ChevronLeft size={16} />
        </Link>
        <div className="flex items-center gap-2 rounded-lg border border-white/10 bg-white/[0.02] px-4 py-2 text-sm font-semibold text-white">
          <CalendarDays size={15} className="text-slate-400" /> {weekLabel(week)}
          {week === thisWeek && <span className="rounded-md bg-indigo-500 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-onaccent">This week</span>}
          {week === addDays(thisWeek, 7) && <span className="rounded-md bg-white/10 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-slate-300">Next week</span>}
        </div>
        <Link href={navLink(nextW)} aria-label="Next week" className="grid h-9 w-9 place-items-center rounded-lg border border-white/10 text-slate-300 transition hover:border-white/25 hover:text-white">
          <ChevronRight size={16} />
        </Link>
        {week !== thisWeek && (
          <Link href="/plan" className="ml-1 text-sm font-medium text-indigo-500 transition hover:text-indigo-400">
            Back to this week
          </Link>
        )}
      </div>

      {error && <div className="mb-4 rounded-xl border border-rose-500/30 bg-rose-500/[0.07] px-4 py-3 text-sm text-slate-200">{error}</div>}

      {!plan ? (
        <Card className="grid place-items-center px-6 py-16 text-center">
          <div className="grid h-12 w-12 place-items-center rounded-2xl bg-indigo-500/15 text-indigo-300">
            <Sparkles size={22} />
          </div>
          <h2 className="mt-4 text-lg font-semibold text-white">Nothing planned for {weekLabel(week)}</h2>
          <p className="mt-1 max-w-md text-sm text-slate-400">
            Tell Claude how much time you have and what you care about. It looks at what you have studied, what is due for revision and what is still new, and lays out each day.
          </p>
          <div className="mt-5">
            <PlanButton key={`empty-${week}`} week={week} today={today} settings={settings} planned={weeks} />
          </div>
        </Card>
      ) : (
        <>
          <div className="mb-5 grid gap-4 lg:grid-cols-3">
            <Card className="p-5 lg:col-span-2">
              <div className="flex items-start gap-5">
                <Ring pct={pct} size={84}>
                  <div>
                    <div className="text-xl font-bold tabular-nums text-white">{pct}%</div>
                    <div className="-mt-0.5 text-[10px] text-slate-500">done</div>
                  </div>
                </Ring>
                <div className="min-w-0 flex-1">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">This week's idea</div>
                  <p className="mt-1 text-sm leading-relaxed text-slate-200">{plan.summary || "No summary was written for this week."}</p>
                </div>
              </div>
            </Card>
            <Card className="p-5">
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <div className="text-xl font-bold tabular-nums text-white">
                    {doneCount}
                    <span className="text-sm font-normal text-slate-500"> / {all.length}</span>
                  </div>
                  <div className="text-xs text-slate-500">tasks done</div>
                </div>
                <div>
                  <div className="text-xl font-bold tabular-nums text-white">
                    {minutesText(doneMin)}
                    <span className="text-sm font-normal text-slate-500"> / {minutesText(totalMin)}</span>
                  </div>
                  <div className="text-xs text-slate-500">time done</div>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {mix.map(({ k, n }) => (
                  <span key={k} className={`rounded-md border px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${KIND[k].chip}`}>
                    {n} {KIND[k].label}
                  </span>
                ))}
              </div>
              <div className="mt-3 flex items-center justify-between text-[11px] text-slate-600">
                <span>
                  {plan.goal ? `${plan.goal.hoursPerDay} h a day` : ""}
                  {plan.goal && plan.goal.daysOff.length ? ` · off ${plan.goal.daysOff.map((d) => WEEKDAYS[weekdayOf(d)]).join(", ")}` : ""}
                </span>
                <button onClick={() => (confirmDelete ? remove() : setConfirmDelete(true))} className={`inline-flex items-center gap-1 transition ${confirmDelete ? "font-semibold text-rose-500" : "hover:text-slate-300"}`}>
                  <Trash2 size={11} /> {confirmDelete ? "Sure? Click again" : "Delete plan"}
                </button>
              </div>
            </Card>
          </div>

          <div className="space-y-3">
            {rows.map(({ d, tasks }) => (
              <DayCard
                key={d.date}
                day={d}
                week={week}
                today={today}
                tasks={tasks}
                off={plan.goal?.daysOff.includes(d.date) ?? false}
                innerRef={d.date === today ? todayRef : undefined}
                next={next}
                onTick={(t) => patch({ taskId: t.id, done: !t.done })}
                onMove={(t, date) => patch({ taskId: t.id, date })}
                onSessionCreated={(t, n) => patch({ taskId: t.id, ref: `practice:${n}` })}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function DayCard({
  day,
  week,
  today,
  tasks,
  off,
  innerRef,
  next,
  onTick,
  onMove,
  onSessionCreated,
}: {
  day: PlanDay;
  week: string;
  today: string;
  tasks: { t: PlanTask; st: ReturnType<typeof taskState>; href: string | null; sub: string | null }[];
  off: boolean;
  innerRef?: React.RefObject<HTMLDivElement>;
  next: number;
  onTick: (t: PlanTask) => void;
  onMove: (t: PlanTask, date: string) => void;
  onSessionCreated: (t: PlanTask, n: number) => void;
}) {
  const isToday = day.date === today;
  const past = day.date < today;
  const planned = dayMinutes(day);
  const done = tasks.filter((x) => x.st.state === "done").length;
  const wd = WEEKDAYS[weekdayOf(day.date)];
  const empty = tasks.length === 0;
  return (
    <div ref={innerRef} className={`scroll-mt-4 rounded-2xl border bg-gradient-to-b from-slate-900/70 to-slate-950/40 ${isToday ? "border-indigo-400/50 ring-1 ring-indigo-400/20" : "border-white/10"} ${past && !isToday ? "opacity-80" : ""}`}>
      <div className="flex flex-col gap-3 p-4 sm:flex-row sm:gap-5">
        <div className="flex shrink-0 items-center gap-3 sm:w-36 sm:flex-col sm:items-start sm:gap-1">
          <div className="flex items-baseline gap-2">
            <span className={`text-lg font-bold ${isToday ? "text-indigo-500" : "text-white"}`}>{wd}</span>
            <span className="text-sm text-slate-500">{shortDate(day.date)}</span>
          </div>
          {isToday && <span className="rounded-md bg-indigo-500 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-onaccent">Today</span>}
          {!empty && (
            <div className="text-xs text-slate-500 sm:mt-1">
              {done} of {tasks.length} done · {minutesText(planned)}
            </div>
          )}
        </div>
        <div className="min-w-0 flex-1">
          {day.focus && !empty && <div className="mb-1 px-2 text-xs font-semibold uppercase tracking-wide text-slate-400">{day.focus}</div>}
          {empty ? (
            <div className="px-2 py-2 text-sm text-slate-500">{off ? "Day off" : past ? "Nothing was planned" : "Nothing planned. A free day."}</div>
          ) : (
            <div className="space-y-0.5">
              {tasks.map(({ t, st, href, sub }) => (
                <TaskRow
                  key={t.id}
                  task={t}
                  date={day.date}
                  week={week}
                  today={today}
                  st={st}
                  href={href}
                  sub={sub}
                  nextSession={next}
                  onTick={() => onTick(t)}
                  onMove={(date) => onMove(t, date)}
                  onSessionCreated={(n) => onSessionCreated(t, n)}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
