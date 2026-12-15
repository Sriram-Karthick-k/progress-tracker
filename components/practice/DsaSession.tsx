"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, ExternalLink, Flag, RotateCcw, SkipForward, Trophy, X } from "lucide-react";
import { Card } from "@/components/ui";
import { useProgress } from "@/components/ProgressProvider";
import { isLongBox, type DsaProblem, type DsaSession as DsaSessionData, type PracticeStatus } from "@/lib/practiceParse";
import { DeadlinePanel } from "./DeadlinePanel";
import { SessionHeader } from "./SessionHeader";
import { PracticeTimer } from "./PracticeTimer";
import { LEVEL_COLOR, STATUS_STYLE, appId, effectiveStatus, isFinished, summarize, useRecordLeetCodeSolves } from "./shared";

/* ------------------------------ a problem card ------------------------------ */

function ProblemCard({ p, status, appDone, busy, act }: { p: DsaProblem; status: PracticeStatus; appDone: boolean; busy: boolean; act: (status?: PracticeStatus, start?: boolean) => void }) {
  const done = isFinished(status);
  const started = [p.startDate, p.startTime].filter(Boolean).join(" ");
  // what you can do next, as one segmented control: Start / Solved / Failed / Skip, only the ones that make sense now
  const choices: { key: string; label: string; icon: React.ReactNode; tone: string; run: () => void }[] = [];
  if (status === "Not started") choices.push({ key: "start", label: "Start", icon: <Flag size={13} />, tone: "text-indigo-400 hover:bg-indigo-500/10", run: () => act(undefined, true) });
  if (status !== "Solved") choices.push({ key: "solved", label: "Solved", icon: <Check size={13} />, tone: "text-emerald-400 hover:bg-emerald-500/10", run: () => act("Solved") });
  if (status !== "Failed" && (status === "In progress" || done)) choices.push({ key: "failed", label: "Failed", icon: <X size={13} />, tone: "text-rose-400 hover:bg-rose-500/10", run: () => act("Failed") });
  if (status !== "Skipped") choices.push({ key: "skip", label: "Skip", icon: <SkipForward size={13} />, tone: "text-slate-400 hover:bg-white/[0.06] hover:text-white", run: () => act("Skipped") });
  return (
    <article id={p.q.toLowerCase()} className="scroll-mt-6">
      <Card className="p-4 sm:p-5">
        <div className="flex items-start gap-3.5 sm:gap-4">
          <div
            className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-white/10 bg-white/[0.04] text-sm font-bold text-white sm:h-12 sm:w-12 sm:text-base"
            style={{ boxShadow: `inset 0 -3px 0 ${LEVEL_COLOR[p.level] ?? "#475569"}` }}
          >
            {p.q}
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="text-base font-semibold leading-snug text-white sm:text-lg">
              {p.url ? (
                <a href={p.url} target="_blank" rel="noopener noreferrer" className="hover:text-indigo-400">
                  {p.number ? <span className="tabular-nums text-slate-500">{p.number}. </span> : null}
                  {p.title}
                </a>
              ) : (
                p.title
              )}
            </h3>
            <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-xs">
              <span className="font-bold" style={{ color: LEVEL_COLOR[p.level] }}>{p.level}</span>
              <span className="rounded-md border border-white/10 bg-white/[0.04] px-2 py-0.5 font-semibold tabular-nums text-slate-300">{p.points} pts</span>
              <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-semibold ${STATUS_STYLE[status].pill}`}>
                <span className={`h-1.5 w-1.5 rounded-full ${STATUS_STYLE[status].dot}`} /> {status}
              </span>
              {appDone && status !== "Solved" && <span className="text-emerald-400" title="LeetCode shows this problem as solved">also solved on LeetCode</span>}
              {started && <span className="text-slate-500">started {started}</span>}
            </div>
          </div>
        </div>

        <div className="mt-4 flex flex-col gap-2 border-t border-white/10 pt-4 sm:flex-row sm:items-center sm:justify-between">
          {p.url ? (
            <a href={p.url} target="_blank" rel="noopener noreferrer" className="inline-flex h-9 items-center justify-center gap-2 rounded-lg border border-white/10 px-3.5 text-sm font-semibold text-slate-200 transition hover:border-indigo-400/50 hover:text-white">
              <ExternalLink size={14} /> Open on LeetCode
            </a>
          ) : (
            <span />
          )}
          <div className="flex items-center gap-1.5">
            <div className="grid flex-1 grid-flow-col auto-cols-fr divide-x divide-white/10 overflow-hidden rounded-lg border border-white/10 sm:flex-none">
              {choices.map((c) => (
                <button key={c.key} disabled={busy} onClick={c.run} className={`inline-flex h-9 items-center justify-center gap-1.5 px-3.5 text-xs font-semibold transition disabled:opacity-50 sm:text-sm ${c.tone}`}>
                  {c.icon} {c.label}
                </button>
              ))}
            </div>
            {status !== "Not started" && (
              <button disabled={busy} onClick={() => act("Not started")} title="Back to Not started" aria-label="Back to Not started" className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-white/10 text-slate-500 transition hover:border-white/25 hover:text-white disabled:opacity-50">
                <RotateCcw size={14} />
              </button>
            )}
          </div>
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

  return (
    <div className="px-4 py-5 sm:px-6 lg:px-10 lg:py-8">
      <SessionHeader session={session} kindLabel="DSA" accent="text-indigo-400" prev={prev} next={next} />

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

        <aside className="order-first space-y-4 lg:order-none lg:sticky lg:top-6 lg:self-start">
          {isLongBox(session.timeBoxMinutes) ? (
            <DeadlinePanel day={session.day} minutes={session.timeBoxMinutes} solved={sum.solved} total={sum.total} finished={sum.finished} completed={!!session.completedOn} />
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
            <ul className="mt-4 hidden space-y-1.5 lg:block">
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
