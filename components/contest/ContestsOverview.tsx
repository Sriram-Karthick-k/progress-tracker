"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, BookOpen, CalendarDays, Check, Copy, Medal, Sparkles, Target, Trophy } from "lucide-react";
import { Card, PageHeader } from "@/components/ui";
import { useProgress } from "@/components/ProgressProvider";
import type { Contest } from "@/lib/contestParse";
import { LEVEL_COLOR, STATUS_STYLE, appId, effectiveStatus, summarize, useRecordLeetCodeSolves } from "./shared";

const STATE_STYLE = {
  Ready: "border-white/10 bg-white/[0.04] text-slate-300",
  "In progress": "border-sky-500/40 bg-sky-500/10 text-sky-300",
  Finished: "border-emerald-500/40 bg-emerald-500/10 text-emerald-300",
} as const;

function Stat({ icon, label, value, hint }: { icon: React.ReactNode; label: string; value: string; hint?: string }) {
  return (
    <Card className="flex items-center gap-4 p-4">
      <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-indigo-500/15 text-indigo-300">{icon}</div>
      <div className="min-w-0">
        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">{label}</div>
        <div className="text-2xl font-bold tabular-nums text-white">{value}</div>
        {hint && <div className="truncate text-xs text-slate-500">{hint}</div>}
      </div>
    </Card>
  );
}

function CreateCard({ next }: { next: number }) {
  const [count, setCount] = useState(5);
  const [copied, setCopied] = useState(false);
  const prompt = `Create contest ${next}: a blind set of ${count} problems. Use the contest skill.`;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(prompt);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* clipboard blocked: the text is selectable */
    }
  };
  return (
    <Card className="relative overflow-hidden p-5">
      <div className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-indigo-500/10 blur-2xl" />
      <div className="relative flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 max-w-2xl">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Sparkles size={16} className="text-indigo-300" /> Create the next contest
          </div>
          <p className="mt-1.5 text-sm leading-relaxed text-slate-400">
            An LLM writes each contest, not a random picker, so every set is balanced: different patterns, easy to hard, nothing you have already solved. Open a new Claude Code
            conversation in this project and paste this; the contest appears here and in your Problems list. In any other chat, attach the rules note
            <code className="mx-1 rounded bg-white/10 px-1.5 py-0.5 text-xs text-slate-300">content/notes/contest/overview.md</code>
            and paste the output of
            <code className="mx-1 rounded bg-white/10 px-1.5 py-0.5 text-xs text-slate-300">node scripts/contest-tools.mjs export</code>.
          </p>
        </div>
        <Link
          href="/notebook/contest/overview"
          className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-sm font-medium text-slate-300 transition hover:border-indigo-400/50 hover:text-white"
        >
          <BookOpen size={14} /> How it works
        </Link>
      </div>
      <div className="relative mt-4 flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm text-slate-400">
          Problems
          <input
            type="number"
            min={1}
            max={60}
            value={count}
            onChange={(e) => setCount(Math.max(1, Math.min(60, Number(e.target.value) || 1)))}
            aria-label="Number of problems"
            className="w-16 rounded-lg border border-white/10 bg-slate-950 px-2 py-1.5 text-center text-sm text-white outline-none focus:border-indigo-400/60"
          />
        </label>
        <code className="min-w-0 flex-1 rounded-lg border border-white/10 bg-slate-950/80 px-3 py-2 text-[13px] text-slate-300 [overflow-wrap:anywhere]">{prompt}</code>
        <button
          onClick={copy}
          className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-500 px-3.5 py-2 text-sm font-semibold text-onaccent transition hover:bg-indigo-400"
        >
          {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? "Copied" : "Copy"}
        </button>
      </div>
    </Card>
  );
}

export function ContestsOverview({ contests, next }: { contests: Contest[]; next: number }) {
  const { get } = useProgress();
  useRecordLeetCodeSolves(contests);
  const app = (id: string) => get(id).status;
  const sums = contests.map((c) => ({ c, s: summarize(c, app) }));
  const problems = sums.reduce((n, x) => n + x.s.total, 0);
  const solved = sums.reduce((n, x) => n + x.s.solved, 0);
  const points = sums.reduce((n, x) => n + x.s.points, 0);
  const totalPoints = sums.reduce((n, x) => n + x.s.totalPoints, 0);
  const finished = sums.filter((x) => x.s.state === "Finished");
  const best = finished.reduce<(typeof sums)[number] | null>((b, x) => (!b || x.s.points / (x.s.totalPoints || 1) > b.s.points / (b.s.totalPoints || 1) ? x : b), null);

  return (
    <div className="px-4 py-6 sm:px-6 lg:px-10 lg:py-8">
      <PageHeader title="Contests" subtitle="Timed, blind sets of LeetCode problems, easy to hard. Solve them on LeetCode; this page keeps the score, the timer and the record." />

      <div className="mb-5 grid gap-3 sm:grid-cols-3">
        <Stat icon={<Trophy size={20} />} label="Contests" value={`${finished.length} / ${contests.length}`} hint="finished of created" />
        <Stat icon={<Target size={20} />} label="Solved" value={`${solved} / ${problems}`} hint="problems across all contests" />
        <Stat
          icon={<Medal size={20} />}
          label="Points"
          value={`${points} / ${totalPoints}`}
          hint={best ? `best: Contest ${best.c.n}, ${best.s.points} of ${best.s.totalPoints}` : "finish a contest to see your best"}
        />
      </div>

      <div className="mb-8">
        <CreateCard next={next} />
      </div>

      {contests.length === 0 ? (
        <Card className="px-6 py-16 text-center text-sm text-slate-500">No contests yet. Create one with the prompt above.</Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {[...sums].reverse().map(({ c, s }) => {
            const pct = s.totalPoints ? Math.round((s.points / s.totalPoints) * 100) : 0;
            return (
              <Link key={c.n} href={`/contest/${c.n}`} className="group block">
                <Card className="h-full p-5 transition hover:-translate-y-0.5 hover:border-indigo-400/40 hover:ring-1 hover:ring-indigo-400/20">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Contest {c.n}</div>
                      <div className="mt-0.5 truncate text-lg font-semibold text-white group-hover:text-indigo-200">{c.title}</div>
                    </div>
                    <span className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${STATE_STYLE[s.state]}`}>{s.state}</span>
                  </div>

                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                    {c.day && (
                      <span className="inline-flex items-center gap-1">
                        <CalendarDays size={12} /> {c.day}
                      </span>
                    )}
                    <span>{c.problems.length} problems</span>
                    {c.timeBoxMinutes ? <span>{Math.floor(c.timeBoxMinutes / 60)}h {String(c.timeBoxMinutes % 60).padStart(2, "0")}m</span> : null}
                  </div>

                  {/* one tile per problem: its level on the border, its status in the fill */}
                  <div className="mt-4 flex flex-wrap gap-1.5">
                    {c.problems.map((p) => {
                      const st = effectiveStatus(p, p.number ? get(appId(p)).status : undefined);
                      return (
                        <span
                          key={p.q}
                          title={`${p.q} · ${p.title} · ${p.level} · ${STATUS_STYLE[st].label}`}
                          className={`grid h-8 min-w-[2.25rem] place-items-center rounded-lg border px-1.5 text-[11px] font-bold ${STATUS_STYLE[st].fill}`}
                          style={{ boxShadow: `inset 0 -2px 0 ${LEVEL_COLOR[p.level] ?? "#475569"}` }}
                        >
                          {p.q}
                        </span>
                      );
                    })}
                  </div>

                  <div className="mt-4">
                    <div className="mb-1.5 flex items-baseline justify-between text-xs">
                      <span className="text-slate-400">
                        <span className="text-base font-bold tabular-nums text-white">{s.points}</span> / {s.totalPoints} points
                      </span>
                      <span className="text-slate-500">{s.solved} of {s.total} solved</span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
                      <div className="h-full rounded-full bg-gradient-to-r from-indigo-400 to-emerald-400" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                  <div className="mt-4 flex items-center justify-end gap-1 text-sm font-medium text-indigo-300 transition group-hover:gap-2">
                    Open <ArrowRight size={14} />
                  </div>
                </Card>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
