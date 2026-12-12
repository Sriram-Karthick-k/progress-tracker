"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { ArrowRight, Check, Loader2, Minus, Plus, Sparkles, Square, X } from "lucide-react";
import type { PlanJobView } from "@/lib/planJob";
import { WEEKDAYS, addDays, mondayOf, weekLabel } from "@/lib/planParse";
import type { PlanSettings } from "@/lib/plan";

const MAX_FOCUS = 300;

const clock = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/** What a running job is doing: step labels only. */
function Progress({ job, now, onStop }: { job: PlanJobView; now: number; onStop: () => void }) {
  const shown = job.steps.slice(-6);
  return (
    <div>
      <div className="flex items-center gap-2 text-sm font-semibold text-white">
        <Loader2 size={15} className="animate-spin text-indigo-300" /> Planning {weekLabel(job.week)}
        <span className="ml-auto text-xs font-normal tabular-nums text-slate-400">{clock(now - job.startedAt)}</span>
      </div>
      <ul className="mt-4 space-y-2 text-sm">
        {shown.map((s, i) => (
          <li key={i} className={`flex items-center gap-2.5 ${i === shown.length - 1 ? "text-slate-100" : "text-slate-500"}`}>
            {i === shown.length - 1 ? <Loader2 size={13} className="animate-spin text-indigo-300" /> : <Check size={13} className="text-emerald-400" />} {s}
          </li>
        ))}
      </ul>
      <div className="mt-5 flex items-center justify-between gap-3 text-xs text-slate-500">
        <span>This takes a minute or two. You can close this window; it keeps going.</span>
        <button onClick={onStop} className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-white/10 px-2.5 py-1.5 font-semibold text-slate-300 transition hover:border-rose-400/50 hover:text-rose-300">
          <Square size={11} /> Stop
        </button>
      </div>
    </div>
  );
}

export function PlanButton({ week, today, settings, planned }: { week: string; today: string; settings: PlanSettings; planned: string[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const thisWeek = mondayOf(today);
  const nextWeek = addDays(thisWeek, 7);
  // the weeks that can be planned: this one, next one, and the one being looked at when it is within a month
  const choices = [thisWeek, nextWeek, ...(week !== thisWeek && week !== nextWeek && week > thisWeek && week <= addDays(thisWeek, 28) ? [week] : [])];
  const [target, setTarget] = useState(choices.includes(week) ? week : thisWeek);
  const [hours, setHours] = useState(settings.hoursPerDay);
  const [off, setOff] = useState<number[]>(settings.weekdaysOff);
  const [focus, setFocus] = useState(settings.focus);
  const [available, setAvailable] = useState(false);
  const [job, setJob] = useState<PlanJobView | null>(null);
  const [hidden, setHidden] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const watched = useRef(new Set<string>()); // jobs seen running in this page: only those are reported when they end
  const handled = useRef<string | null>(null);

  const poll = useCallback(async () => {
    try {
      const d = await (await fetch("/api/plan/generate", { cache: "no-store" })).json();
      setAvailable(!!d.available);
      const j: PlanJobView | null = d.job ?? null;
      if (j?.state === "running") watched.current.add(j.id);
      setJob(j);
    } catch {
      /* the page keeps working without it */
    }
  }, []);
  useEffect(() => {
    setMounted(true);
    void poll();
  }, [poll]);
  const running = job?.state === "running";
  useEffect(() => {
    if (!running) return;
    const a = window.setInterval(poll, 1500);
    const b = window.setInterval(() => setNow(Date.now()), 1000);
    return () => {
      window.clearInterval(a);
      window.clearInterval(b);
    };
  }, [running, poll]);
  useEffect(() => {
    if (job?.state === "done" && watched.current.has(job.id) && handled.current !== job.id) {
      handled.current = job.id;
      router.push(`/plan?week=${job.week}`);
      router.refresh();
    }
  }, [job, router]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const reported = job && watched.current.has(job.id) && job.id !== hidden ? job : null;
  const finished = reported && reported.state !== "running" ? reported : null;
  const replacing = planned.includes(target);
  const studyDays = 7 - off.length;

  async function generate() {
    setError("");
    setHidden(null);
    const body = { week: target, hoursPerDay: hours, weekdaysOff: off, focus: focus.trim() };
    const r = await fetch("/api/plan/generate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    const d = await r?.json().catch(() => ({}));
    if (!r?.ok) setError(d?.error || "Could not start.");
    else {
      watched.current.add(d.job.id);
      setJob(d.job);
    }
  }
  async function stop() {
    await fetch("/api/plan/generate", { method: "DELETE" }).catch(() => null);
    void poll();
  }
  const toggleDay = (d: number) => setOff((cur) => (cur.includes(d) ? cur.filter((x) => x !== d) : cur.length >= 6 ? cur : [...cur, d].sort()));

  const label = (w: string) => (w === thisWeek ? "This week" : w === nextWeek ? "Next week" : weekLabel(w));
  const hasPlan = planned.includes(week);

  const dialog = (
    <div className="fixed inset-0 z-50 grid place-items-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setOpen(false)} />
      <div role="dialog" aria-modal="true" aria-label="Plan a week" className="relative max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-white/10 bg-slate-900 p-6 shadow-2xl">
        <button onClick={() => setOpen(false)} aria-label="Close" className="absolute right-4 top-4 rounded-md p-1 text-slate-500 transition hover:text-white">
          <X size={16} />
        </button>
        <div className="text-[11px] font-bold uppercase tracking-wider text-indigo-400">Weekly plan</div>
        <h2 className="mt-1 text-xl font-bold tracking-tight text-white">Plan a week with Claude</h2>
        <p className="mt-1 text-sm text-slate-400">Claude reads your progress and notes, then decides what to learn, revise and practise.</p>

        {running && reported ? (
          <div className="mt-5">
            <Progress job={reported} now={now} onStop={stop} />
          </div>
        ) : finished ? (
          <div className="mt-5">
            {finished.state === "done" ? (
              <div className="flex items-center gap-3 rounded-xl border border-emerald-500/40 bg-emerald-500/[0.07] p-4 text-sm">
                <Check size={18} className="text-emerald-400" />
                <div className="min-w-0 flex-1 font-semibold text-white">The plan for {weekLabel(finished.week)} is ready</div>
                <button
                  onClick={() => {
                    setOpen(false);
                    router.push(`/plan?week=${finished.week}`);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-500 px-3.5 py-2 text-sm font-semibold text-onaccent transition hover:bg-indigo-400"
                >
                  Open <ArrowRight size={14} />
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-4 text-sm">
                <X size={18} className={finished.state === "stopped" ? "text-slate-400" : "text-rose-400"} />
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-white">{finished.state === "stopped" ? "Stopped" : "It did not work"}</div>
                  <div className="text-slate-400">{finished.state === "stopped" ? "Nothing was changed." : finished.error}</div>
                </div>
              </div>
            )}
            <button onClick={() => setHidden(finished.id)} className="mt-4 text-sm font-medium text-indigo-500 transition hover:text-indigo-400">
              {finished.state === "done" ? "Plan another week" : "Try again"}
            </button>
          </div>
        ) : (
          <>
            <div className="mt-5">
              <div className="mb-2 text-sm font-semibold text-white">Which week</div>
              <div className="flex flex-wrap gap-1.5">
                {choices.map((w) => (
                  <button
                    key={w}
                    onClick={() => setTarget(w)}
                    aria-pressed={target === w}
                    className={`rounded-lg border px-3 py-2 text-left text-xs font-semibold transition ${target === w ? "border-indigo-400/60 bg-indigo-500/15 text-slate-100" : "border-white/10 text-slate-400 hover:border-white/25 hover:text-white"}`}
                  >
                    {label(w)}
                    <span className="ml-1.5 font-normal text-slate-500">{weekLabel(w)}</span>
                  </button>
                ))}
              </div>
              {target === thisWeek && today > thisWeek && <div className="mt-1.5 text-xs text-slate-500">Days that have passed stay as they are; Claude plans from today.</div>}
            </div>

            <div className="mt-4 flex items-center justify-between gap-4 rounded-xl border border-white/10 bg-white/[0.02] px-4 py-3">
              <div>
                <div className="text-sm font-semibold text-white">Study time a day</div>
                <div className="text-xs text-slate-500">about {Math.round(hours * studyDays * 10) / 10} hours across {studyDays} {studyDays === 1 ? "day" : "days"}</div>
              </div>
              <div className="flex items-center gap-1">
                <button onClick={() => setHours((h) => Math.max(0.5, h - 0.5))} aria-label="Less time" className="grid h-8 w-8 place-items-center rounded-lg border border-white/10 text-slate-300 transition hover:border-white/25 hover:text-white">
                  <Minus size={14} />
                </button>
                <div className="w-14 text-center text-lg font-bold tabular-nums text-white">{hours} h</div>
                <button onClick={() => setHours((h) => Math.min(10, h + 0.5))} aria-label="More time" className="grid h-8 w-8 place-items-center rounded-lg border border-white/10 text-slate-300 transition hover:border-white/25 hover:text-white">
                  <Plus size={14} />
                </button>
              </div>
            </div>

            <div className="mt-3 rounded-xl border border-white/10 bg-white/[0.02] px-4 py-3">
              <div className="text-sm font-semibold text-white">Days off</div>
              <div role="group" aria-label="Days off" className="mt-2 flex flex-wrap gap-1.5">
                {WEEKDAYS.map((n, d) => (
                  <button
                    key={n}
                    onClick={() => toggleDay(d)}
                    aria-pressed={off.includes(d)}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${off.includes(d) ? "border-rose-400/50 bg-rose-500/15 text-slate-100" : "border-white/10 text-slate-400 hover:border-white/25 hover:text-white"}`}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-3 rounded-xl border border-white/10 bg-white/[0.02] px-4 py-3">
              <div className="flex items-center justify-between">
                <label htmlFor="plan-focus" className="text-sm font-semibold text-white">
                  Focus <span className="font-normal text-slate-500">(optional)</span>
                </label>
                <span className="text-[11px] tabular-nums text-slate-600">
                  {focus.length}/{MAX_FOCUS}
                </span>
              </div>
              <textarea
                id="plan-focus"
                value={focus}
                maxLength={MAX_FOCUS}
                onChange={(e) => setFocus(e.target.value)}
                rows={2}
                placeholder="e.g. Spring Boot basics and graphs. Interview in 6 weeks. Go light on DSA."
                className="mt-2 w-full resize-none rounded-lg border border-white/10 bg-slate-950/70 px-3 py-2 text-sm text-white outline-none placeholder:text-slate-600 focus:border-indigo-400/60"
              />
            </div>

            {replacing && <div className="mt-3 text-xs text-amber-500">This replaces the plan for {weekLabel(target)}. Days that have passed are kept as they are.</div>}
            {available ? (
              <button onClick={generate} className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-500 px-4 py-3 text-sm font-semibold text-onaccent transition hover:bg-indigo-400">
                <Sparkles size={15} /> {replacing ? "Plan again" : "Plan the week"}
              </button>
            ) : (
              <div className="mt-5 rounded-xl border border-amber-500/30 bg-amber-500/[0.06] px-4 py-3 text-sm text-slate-300">
                The <code className="text-slate-200">claude</code> command was not found on this PC, so a plan cannot be made from here.
              </div>
            )}
            {error && <div className="mt-3 text-sm text-rose-500">{error}</div>}
          </>
        )}
      </div>
    </div>
  );

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-2 rounded-xl bg-indigo-500 px-4 py-2.5 text-sm font-semibold text-onaccent shadow-lg shadow-indigo-500/20 transition hover:bg-indigo-400"
      >
        {running && reported ? (
          <>
            <Loader2 size={15} className="animate-spin" /> Planning · {clock(now - reported.startedAt)}
          </>
        ) : (
          <>
            <Sparkles size={15} /> {hasPlan ? "Re-plan with Claude" : "Plan with Claude"}
          </>
        )}
      </button>
      {mounted && open && createPortal(dialog, document.body)}
    </>
  );
}
