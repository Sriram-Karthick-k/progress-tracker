"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Check, ExternalLink, Flag, Pause, Play, RotateCcw, SkipForward, Timer, Trophy, X } from "lucide-react";
import { Card } from "@/components/ui";
import { useProgress } from "@/components/ProgressProvider";
import type { Contest, ContestProblem, ContestStatus } from "@/lib/contestParse";
import { LEVEL_COLOR, STATUS_STYLE, appId, effectiveStatus, isFinished, summarize, useRecordLeetCodeSolves } from "./shared";

/* ---------------------------------- timer ---------------------------------- */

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

// A stopwatch against the contest's time box. It is only a convenience in this browser (it is not
// written to the note), and it keeps running if you close the tab.
function ContestTimer({ n, minutes }: { n: number; minutes: number | null }) {
  const key = `contest.timer.${n}`;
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

/* ------------------------------ a problem card ------------------------------ */

function ProblemCard({ p, status, appDone, busy, act }: { p: ContestProblem; status: ContestStatus; appDone: boolean; busy: boolean; act: (status?: ContestStatus, start?: boolean) => void }) {
  const done = isFinished(status);
  const act1 = "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition disabled:opacity-50";
  const started = [p.startDate, p.startTime].filter(Boolean).join(" ");
  return (
    <article id={p.q.toLowerCase()} className="scroll-mt-6">
      <Card className="p-5">
        <div className="flex flex-wrap items-start gap-4">
          <div
            className="grid h-12 w-12 shrink-0 place-items-center rounded-xl border border-white/10 bg-white/[0.04] text-base font-bold text-white"
            style={{ boxShadow: `inset 0 -3px 0 ${LEVEL_COLOR[p.level] ?? "#475569"}` }}
          >
            {p.q}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <h3 className="text-lg font-semibold text-white">
                {p.url ? (
                  <a href={p.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 hover:text-indigo-300">
                    {p.number ? <span className="tabular-nums text-slate-500">{p.number}.</span> : null} {p.title} <ExternalLink size={13} className="text-slate-500" />
                  </a>
                ) : (
                  p.title
                )}
              </h3>
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
              <span className="font-bold" style={{ color: LEVEL_COLOR[p.level] }}>{p.level}</span>
              <span className="rounded-md border border-white/10 bg-white/[0.04] px-2 py-0.5 font-semibold tabular-nums text-slate-300">{p.points} pts</span>
              <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-semibold ${STATUS_STYLE[status].pill}`}>
                <span className={`h-1.5 w-1.5 rounded-full ${STATUS_STYLE[status].dot}`} /> {status}
              </span>
              {appDone && status !== "Solved" && <span className="text-emerald-400/80" title="LeetCode shows this problem as solved">also solved on LeetCode</span>}
              {started && <span className="text-slate-500">started {started}</span>}
            </div>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          {p.url && (
            <a href={p.url} target="_blank" rel="noopener noreferrer" className={`${act1} border-white/10 text-slate-300 hover:border-indigo-400/50 hover:text-white`}>
              <ExternalLink size={13} /> Open on LeetCode
            </a>
          )}
          <span className="mx-1 hidden h-5 w-px bg-white/10 sm:block" />
          {status === "Not started" && (
            <button disabled={busy} onClick={() => act(undefined, true)} className={`${act1} border-transparent bg-indigo-500 text-onaccent hover:bg-indigo-400`}>
              <Flag size={13} /> Start
            </button>
          )}
          {status !== "Solved" && (
            <button disabled={busy} onClick={() => act("Solved")} className={`${act1} border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/10`}>
              <Check size={13} /> Solved
            </button>
          )}
          {status !== "Failed" && (status === "In progress" || done) && (
            <button disabled={busy} onClick={() => act("Failed")} className={`${act1} border-rose-500/40 text-rose-300 hover:bg-rose-500/10`}>
              <X size={13} /> Failed
            </button>
          )}
          {status !== "Skipped" && (
            <button disabled={busy} onClick={() => act("Skipped")} className={`${act1} border-white/10 text-slate-400 hover:border-white/25 hover:text-white`}>
              <SkipForward size={13} /> Skip
            </button>
          )}
          {status !== "Not started" && (
            <button disabled={busy} onClick={() => act("Not started")} className={`${act1} border-white/10 text-slate-500 hover:border-white/25 hover:text-white`} title="Back to Not started">
              <RotateCcw size={13} /> Reset
            </button>
          )}
        </div>
      </Card>
    </article>
  );
}

/* --------------------------------- the page --------------------------------- */

export function ContestDetail({ contest, prev, next }: { contest: Contest; prev: number | null; next: number | null }) {
  const router = useRouter();
  const { get } = useProgress();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  useRecordLeetCodeSolves([contest]);

  const app = (id: string) => get(id).status;
  const sum = summarize(contest, app);
  const pct = sum.totalPoints ? Math.round((sum.points / sum.totalPoints) * 100) : 0;

  async function act(q: string, status?: ContestStatus, start?: boolean) {
    setBusy(q);
    setError("");
    try {
      const res = await fetch("/api/contests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contest: contest.n, q, status, start }),
      });
      if (!res.ok) setError((await res.json().catch(() => ({}))).error || "Could not save.");
      else router.refresh();
    } catch {
      setError("Could not reach the app.");
    } finally {
      setBusy(null);
    }
  }

  const nav = "inline-flex items-center gap-1.5 text-sm text-slate-400 transition hover:text-white";
  return (
    <div className="px-4 py-6 sm:px-6 lg:px-10 lg:py-8">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <Link href="/contest" className={nav}>
          <ArrowLeft size={14} /> All contests
        </Link>
        <div className="flex items-center gap-4">
          {prev !== null && (
            <Link href={`/contest/${prev}`} className={nav}>
              <ArrowLeft size={14} /> Contest {prev}
            </Link>
          )}
          {next !== null && (
            <Link href={`/contest/${next}`} className={nav}>
              Contest {next} <ArrowRight size={14} />
            </Link>
          )}
        </div>
      </div>

      <div className="mb-7">
        <div className="text-[11px] font-bold uppercase tracking-wider text-indigo-300">Contest {contest.n}</div>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-white">{contest.title}</h1>
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-400">
          {contest.day && <span>{contest.day}</span>}
          <span>{contest.problems.length} problems</span>
          <span>{contest.totalPoints} points</span>
          {contest.timeBoxMinutes === null && <span>untimed</span>}
        </div>
      </div>

      {error && <div className="mb-4 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-sm text-rose-200">{error}</div>}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="space-y-4">
          {contest.problems.map((p) => {
            const appStatus = p.number ? app(appId(p)) : undefined;
            return (
              <ProblemCard
                key={p.q}
                p={p}
                status={effectiveStatus(p, appStatus)}
                appDone={appStatus === "DONE"}
                busy={busy === p.q}
                act={(status, start) => act(p.q, status, start)}
              />
            );
          })}
        </div>

        <aside className="space-y-4 lg:sticky lg:top-6 lg:self-start">
          <ContestTimer n={contest.n} minutes={contest.timeBoxMinutes} />
          <Card className="p-5">
            <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-slate-500">
              <Trophy size={14} /> Score
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-4xl font-bold tabular-nums text-white">{sum.points}</span>
              <span className="text-slate-500">/ {sum.totalPoints} points</span>
            </div>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/10">
              <div className="h-full rounded-full bg-gradient-to-r from-indigo-400 to-emerald-400 transition-[width]" style={{ width: `${pct}%` }} />
            </div>
            <div className="mt-3 text-sm text-slate-400">
              {sum.solved} of {sum.total} solved · {sum.finished} of {sum.total} finished
            </div>
            <ul className="mt-4 space-y-1.5">
              {contest.problems.map((p) => {
                const st = effectiveStatus(p, p.number ? app(appId(p)) : undefined);
                return (
                  <li key={p.q} className="flex items-center gap-2 text-xs">
                    <a href={`#${p.q.toLowerCase()}`} className="w-7 font-bold text-slate-300 hover:text-white">{p.q}</a>
                    <span className={`h-1.5 w-1.5 rounded-full ${STATUS_STYLE[st].dot}`} />
                    <span className="min-w-0 flex-1 truncate text-slate-400">{st}</span>
                    <span className="tabular-nums text-slate-500">{st === "Solved" ? p.points : 0}/{p.points}</span>
                  </li>
                );
              })}
            </ul>
          </Card>
        </aside>
      </div>
    </div>
  );
}
