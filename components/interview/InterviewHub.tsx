"use client";

// The front page of the Interview module, laid out as a dashboard you can take in at a glance:
//
//   header        the title, and the voice engine as one status line (a full panel only when it needs attention)
//   carry on      the interview that is not finished, when there is one
//   start | progress   on the left what to start (a job description first, then the four fixed loops); on the right how
//                 the last interviews went (four numbers and one chart)
//   history       every finished interview, one row each
//
// Opening the page starts the engine; the start tiles wait until it is ready. Live rounds are PC only, so a phone sees a
// short note and no engine; the tiles still open the builder, and history and progress read fine on a phone.

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, BarChart3, Code2, Layers, Network, Play, SlidersHorizontal, Sparkles, type LucideIcon } from "lucide-react";
import { PageHeader } from "@/components/ui";
import { EnginePill } from "./EnginePill";
import { HistoryList } from "./HistoryList";
import { TrendsCard } from "./TrendsCard";
import { useMediaQuery } from "./hooks/useMediaQuery";
import { useVoiceEngine } from "./hooks/useVoiceEngine";
import { PRESET_LABEL, PRESET_ROUNDS, totalMinutes } from "@/lib/interviewBuild";
import { groupLoops, progressStats, trendPoints } from "@/lib/interviewTrends";
import { ROUND_LABEL, type LoopSummary, type Preset } from "@/lib/interviewTypes";

const FIXED: { preset: Exclude<Preset, "auto">; note: string; Icon: LucideIcon }[] = [
  { preset: "full", note: "DSA, LLD, HLD and a final interview, one after the other.", Icon: Layers },
  { preset: "dsa", note: "One coding round on a pattern you are weak at.", Icon: Code2 },
  { preset: "design", note: "A class design round, then a system design round.", Icon: Network },
  { preset: "custom", note: "Choose up to eight rounds and their order.", Icon: SlidersHorizontal },
];

const label = "text-xs font-bold uppercase tracking-wider text-slate-500";

/** "Round 2 of 4 · LLD · paused" for the card of an interview that is not finished. */
function progress(l: LoopSummary): string {
  const finished = l.rounds.filter((r) => r.status === "done" || r.status === "break" || r.status === "skipped").length;
  const at = l.rounds.find((r) => r.status === "live" || r.status === "pending");
  const state = l.status === "draft" || l.status === "ready" ? "not started" : l.status;
  if (!at) return `${l.rounds.length} rounds · ${state}`;
  return `Round ${Math.min(finished + 1, l.rounds.length)} of ${l.rounds.length} · ${ROUND_LABEL[at.type]} · ${state}`;
}

export function InterviewHub() {
  const wide = useMediaQuery("(min-width: 768px)");
  const voice = useVoiceEngine({ poll: wide === true });
  const engineReady = wide === false || voice.ready; // a phone does not run the engine, so it never waits for it
  const [loops, setLoops] = useState<LoopSummary[] | null>(null);

  useEffect(() => {
    fetch("/api/interview", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { loops: LoopSummary[] } | null) => setLoops(j?.loops ?? []))
      .catch(() => setLoops([]));
  }, []);

  const { open, history } = groupLoops(loops ?? []);
  // the one being played comes first, so "Carry on" is the one most likely wanted
  const [resume, ...others] = [...open].sort((a, b) => Number(["live", "paused"].includes(b.status)) - Number(["live", "paused"].includes(a.status))).slice(0, 4);
  const points = trendPoints(loops ?? []);
  const stats = progressStats(loops ?? []);
  // ready and starting fit on one line in the header; anything else needs a button or a bar, so it gets a block of its own
  const needsAttention = wide !== false && voice.info !== null && voice.info.state !== "ready" && voice.info.state !== "starting";

  /** The props that make a start tile wait for the engine. */
  const gate = (preset: Preset) => ({
    href: engineReady ? `/interview/new?preset=${preset}` : "#",
    "aria-disabled": !engineReady,
    tabIndex: engineReady ? undefined : -1,
    onClick: (e: React.MouseEvent) => !engineReady && e.preventDefault(),
    title: engineReady ? undefined : "Waiting for the voice engine",
  });
  // a tile that cannot be opened yet does not rise under the pointer
  const gated = engineReady ? "" : "cursor-not-allowed opacity-50";
  const rise = engineReady ? "lift" : "";

  return (
    <div className="px-4 py-6 sm:px-6 lg:px-10 lg:py-8">
      <PageHeader
        title="Interview"
        subtitle="Talk through real interview rounds out loud and get a report on what you said and how you said it."
        actions={wide !== false && !needsAttention ? <EnginePill engine={voice.info} onSetup={() => void voice.setup()} onRestart={() => void voice.restart()} /> : undefined}
      />

      <div className="stagger mx-auto max-w-6xl space-y-6">
        {wide === false && <p className="rounded-lg border border-white/10 bg-white/[0.03] p-3 text-sm text-slate-400">Voice rounds run on the PC, where the microphone and the speech engine are. Open this page there to start one.</p>}

        {needsAttention && (
          <section aria-label="Voice engine">
            <EnginePill engine={voice.info} onSetup={() => void voice.setup()} onRestart={() => void voice.restart()} />
          </section>
        )}

        {wide !== false && resume && (
          <section aria-label="Carry on" className="rounded-2xl border border-indigo-400/30 bg-indigo-500/10 p-4">
            <p className="text-xs font-bold uppercase tracking-wider text-indigo-200">{["live", "paused"].includes(resume.status) ? "Carry on where you stopped" : "Not started yet"}</p>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-bold text-white">
                  Interview #{resume.n} · {resume.company ?? PRESET_LABEL[resume.preset]}
                </p>
                <p className="text-xs text-slate-300">{progress(resume)}</p>
              </div>
              <Link href={`/interview/${resume.n}/live`} className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 px-5 text-sm font-semibold text-onaccent hover:brightness-110 sm:w-auto">
                <Play size={15} aria-hidden /> {["live", "paused"].includes(resume.status) ? "Resume" : "Open"}
              </Link>
            </div>
            {others.length > 0 && (
              <ul aria-label="Also not finished" className="mt-3 divide-y divide-white/10 border-t border-white/10">
                {others.map((l) => (
                  <li key={l.n}>
                    <Link href={`/interview/${l.n}/live`} className="flex items-center justify-between gap-3 py-2.5 text-sm text-slate-200 transition hover:text-white">
                      <span className="min-w-0 truncate">
                        #{l.n} <span className="text-slate-400">· {l.company ?? PRESET_LABEL[l.preset]} · {progress(l)}</span>
                      </span>
                      <ArrowRight size={14} className="shrink-0 text-slate-400" aria-hidden />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        <div className="grid gap-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:items-start">
          <section aria-label="Start an interview" className="min-w-0 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
            <h2 className={label}>Start an interview</h2>
            <Link {...gate("auto")} className={`${rise} group mt-3 flex items-start gap-3 rounded-xl border border-indigo-400/30 bg-indigo-500/10 p-4 transition ${engineReady ? "hover:border-indigo-300/50 hover:bg-indigo-500/15" : gated}`}>
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-indigo-500/20 text-indigo-200">
                <Sparkles size={20} aria-hidden />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-base font-bold text-white">{PRESET_LABEL.auto}</span>
                <span className="mt-0.5 block text-sm text-slate-300">Paste the job description, with the company if you like. The rounds are planned for that job.</span>
              </span>
              <ArrowRight size={16} className="mt-1 shrink-0 text-slate-400 transition group-hover:text-white" aria-hidden />
            </Link>

            <div className="stagger mt-3 grid grid-cols-2 gap-3">
              {FIXED.map(({ preset, note, Icon }) => {
                const rounds = PRESET_ROUNDS[preset];
                return (
                  <Link key={preset} {...gate(preset)} className={`${rise} group flex min-w-0 flex-col rounded-xl border border-white/10 bg-white/[0.03] p-3 transition ${engineReady ? "hover:border-white/25 hover:bg-white/[0.06]" : gated}`}>
                    <span className="flex items-center gap-2">
                      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-indigo-500/15 text-indigo-200">
                        <Icon size={16} aria-hidden />
                      </span>
                      <span className="min-w-0 flex-1 text-sm font-bold leading-tight text-white">{PRESET_LABEL[preset]}</span>
                    </span>
                    <span className="mt-2 block text-xs leading-snug text-slate-400">{note}</span>
                    <span className="mt-auto flex flex-wrap items-center gap-1 pt-2">
                      {rounds.map((r, i) => (
                        <span key={i} className="rounded bg-white/[0.06] px-1.5 py-0.5 text-[10px] font-semibold text-slate-300">
                          {r.type === "final" ? "Final" : ROUND_LABEL[r.type]}
                        </span>
                      ))}
                      <span className="ml-auto text-[11px] text-slate-500">{rounds.length ? `${totalMinutes(rounds)} min` : "1–8 rounds"}</span>
                    </span>
                  </Link>
                );
              })}
            </div>
          </section>

          {loops === null ? (
            <div className="h-72 animate-pulse rounded-2xl border border-white/10 bg-white/[0.03]" aria-hidden />
          ) : points.length > 0 ? (
            <TrendsCard points={points} stats={stats} />
          ) : (
            <section aria-label="Progress" className="rounded-2xl border border-dashed border-white/15 p-6 text-center">
              <span className="mx-auto grid h-10 w-10 place-items-center rounded-xl bg-indigo-500/15 text-indigo-200">
                <BarChart3 size={20} aria-hidden />
              </span>
              <h2 className="mt-3 text-sm font-bold text-white">Your progress shows up here</h2>
              <p className="mx-auto mt-1 max-w-xs text-xs text-slate-400">Finish an interview and you get your score, how it changed, your speaking pace and a chart after each one.</p>
            </section>
          )}
        </div>

        {loops === null ? (
          <div className="h-40 animate-pulse rounded-2xl border border-white/10 bg-white/[0.03]" aria-hidden />
        ) : history.length > 0 ? (
          <section aria-label="History">
            <div className="flex items-baseline justify-between gap-3">
              <h2 className={label}>History</h2>
              <span className="text-xs text-slate-500">
                {history.length} {history.length === 1 ? "interview" : "interviews"}
              </span>
            </div>
            <HistoryList loops={history} canDelete={wide !== false} onDeleted={(n) => setLoops((all) => (all ?? []).filter((l) => l.n !== n))} />
          </section>
        ) : (
          <section aria-label="History" className="rounded-2xl border border-dashed border-white/15 p-6 text-center text-sm text-slate-400">
            No finished interviews yet. Each one you finish is listed here with its score, its rounds and a link to the full report.
          </section>
        )}
      </div>
    </div>
  );
}
