"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Check, ExternalLink, Flag, RotateCcw, SkipForward, Trophy, X } from "lucide-react";
import { Card } from "@/components/ui";
import { useProgress } from "@/components/ProgressProvider";
import { isLongBox, type DsaProblem, type DsaSession as DsaSessionData, type PracticeStatus } from "@/lib/practiceParse";
import { DeadlinePanel } from "./DeadlinePanel";
import { DeleteSession } from "./DeleteSession";
import { PracticeTimer } from "./PracticeTimer";
import { LEVEL_COLOR, STATUS_STYLE, appId, effectiveStatus, isFinished, summarize, useRecordLeetCodeSolves } from "./shared";

/* ------------------------------ a problem card ------------------------------ */

function ProblemCard({ p, status, appDone, busy, act }: { p: DsaProblem; status: PracticeStatus; appDone: boolean; busy: boolean; act: (status?: PracticeStatus, start?: boolean) => void }) {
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

export function DsaSession({ session, prev, next }: { session: DsaSessionData; prev: number | null; next: number | null }) {
  const router = useRouter();
  const { get } = useProgress();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  useRecordLeetCodeSolves([session]);

  const app = (id: string) => get(id).status;
  const sum = summarize(session, app);
  const pct = sum.totalPoints ? Math.round((sum.points / sum.totalPoints) * 100) : 0;

  async function act(q: string, status?: PracticeStatus, start?: boolean) {
    setBusy(q);
    setError("");
    try {
      const res = await fetch("/api/practice", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ session: session.n, q, status, start }),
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
        <Link href="/practice" className={nav}>
          <ArrowLeft size={14} /> All practice
        </Link>
        <div className="flex items-center gap-4">
          <DeleteSession n={session.n} title={session.title} />
          {prev !== null && (
            <Link href={`/practice/${prev}`} className={nav}>
              <ArrowLeft size={14} /> Practice {prev}
            </Link>
          )}
          {next !== null && (
            <Link href={`/practice/${next}`} className={nav}>
              Practice {next} <ArrowRight size={14} />
            </Link>
          )}
        </div>
      </div>

      <div className="mb-7">
        <div className="text-[11px] font-bold uppercase tracking-wider text-indigo-300">Practice {session.n} · DSA</div>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-white">{session.title}</h1>
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-400">
          {session.day && <span>{session.day}</span>}
          <span>{session.items.length} problems</span>
          <span>{session.totalPoints} points</span>
          {session.timeBoxMinutes === null && <span>untimed</span>}
        </div>
      </div>

      {error && <div className="mb-4 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-sm text-rose-200">{error}</div>}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="space-y-4">
          {session.items.map((p) => {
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
          {isLongBox(session.timeBoxMinutes) ? (
            <DeadlinePanel day={session.day} minutes={session.timeBoxMinutes} solved={sum.solved} total={sum.total} finished={sum.finished} />
          ) : (
            <PracticeTimer n={session.n} minutes={session.timeBoxMinutes} />
          )}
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
              {session.items.map((p) => {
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
