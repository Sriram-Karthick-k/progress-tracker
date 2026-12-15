"use client";

// What the room shows once a round is over. Between rounds: the four numbers of the round just finished (as soon as they
// are counted), the next round, an optional five-minute break and Start now. After the last round: where the report is.
// The analysis of the finished round runs in the background; this card follows it, so nothing waits on it.

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Check, Coffee, Loader2, LogOut, Play, SkipForward, Timer } from "lucide-react";
import { ActionMenu } from "@/components/ActionMenu";
import { useAnalysis } from "./report/useAnalysis";
import { ROUND_LABEL, WPM_BAND, type DeliveryMetrics, type PublicLoop, type PublicRound, type WorkspaceKind } from "@/lib/interviewTypes";

const STEP_TEXT = { delivery: "Counting pace, pauses and fillers", affect: "Reading how you came across", rubric: "Scoring the round", report: "Writing the report" } as const;
const WORKSPACE_NOTE: Record<WorkspaceKind, string> = { code: "with a code editor", text: "with a class sketch and notes", canvas: "with a whiteboard", none: "a conversation, no workspace" };
const BREAK_SEC = 300;
const fmt = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;

function Numbers({ m }: { m: DeliveryMetrics }) {
  const pace = m.wpmMedian;
  const paceTone = pace === 0 ? "text-slate-300" : pace < WPM_BAND.min || pace > WPM_BAND.max ? "text-amber-300" : "text-emerald-300";
  const cells = [
    { label: "Pace", value: pace ? `${Math.round(pace)}` : "–", unit: "words/min", tone: paceTone },
    { label: "Fillers", value: m.fillerPer100.toFixed(1), unit: "per 100 words", tone: m.fillerPer100 > 6 ? "text-amber-300" : "text-slate-100" },
    { label: "Long pauses", value: String(m.longPauseCount), unit: "6 s or more", tone: m.longPauseCount > 3 ? "text-amber-300" : "text-slate-100" },
    { label: "You spoke", value: `${Math.round(m.talkRatio * 100)}%`, unit: "of the talking", tone: "text-slate-100" },
  ];
  return (
    <dl className="mt-4 grid grid-cols-2 gap-2">
      {cells.map((c) => (
        <div key={c.label} className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-left">
          <dt className="text-[10px] font-bold uppercase tracking-wider text-slate-500">{c.label}</dt>
          <dd className={`text-lg font-bold tabular-nums ${c.tone}`}>{c.value}</dd>
          <dd className="text-[11px] text-slate-500">{c.unit}</dd>
        </div>
      ))}
    </dl>
  );
}

export function BreakScreen({
  n,
  round,
  next,
  minutes,
  hints,
  onStart,
  onSkip,
}: {
  n: number;
  /** The round that just ended. */
  round: PublicRound;
  /** The round that comes after it, or null after the last one. */
  next: PublicRound | null;
  minutes: number;
  hints: number;
  onStart: () => void;
  /** Skips the next round; resolves to the reason when it was refused. */
  onSkip: () => Promise<string | null>;
}) {
  const router = useRouter();
  const [metrics, setMetrics] = useState<DeliveryMetrics | null>(round.metrics);
  const [finished, setFinished] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [skipping, setSkipping] = useState(false);
  const [leftSec, setLeftSec] = useState<number | null>(null);

  const { info } = useAnalysis(n, true, () => setFinished(true));

  // the numbers are counted first (by code), so they show up long before the scoring is done
  const counted = info.status === "done" || finished || (info.step !== null && info.step !== "delivery");
  useEffect(() => {
    if (!counted || metrics) return;
    fetch(`/api/interview/${n}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: PublicLoop | null) => setMetrics(j?.rounds.find((r) => r.i === round.i)?.metrics ?? null))
      .catch(() => undefined);
  }, [counted, metrics, n, round.i]);

  useEffect(() => {
    if (leftSec === null || leftSec <= 0) return;
    const t = setTimeout(() => setLeftSec((s) => (s === null ? s : s - 1)), 1000);
    return () => clearTimeout(t);
  }, [leftSec]);

  const working = info.status === "running";
  const idle = info.status === "idle" && !finished;
  const failed = info.status === "failed";
  const step = info.step ? STEP_TEXT[info.step] : "Getting started";

  async function skip() {
    setSkipping(true);
    const reason = await onSkip();
    if (reason) {
      setError(reason);
      setSkipping(false);
    }
  }

  return (
    <div className="max-h-full w-full max-w-md overflow-y-auto rounded-2xl border border-white/10 bg-slate-900 p-5 text-center shadow-2xl sm:p-6">
      <div className="mx-auto grid h-11 w-11 place-items-center rounded-full bg-emerald-500/15 text-emerald-300">
        <Check size={22} aria-hidden />
      </div>
      <h2 className="mt-3 text-base font-bold text-white">{next ? "Round done" : "That was the last round"}</h2>
      <p className="mt-1 text-xs text-slate-400">
        {ROUND_LABEL[round.type]} · {Math.max(1, minutes)} min · {hints} {hints === 1 ? "hint" : "hints"}
      </p>

      {metrics && metrics.wpmMedian > 0 ? <Numbers m={metrics} /> : null}

      <p role="status" className="mt-3 flex min-h-4 items-center justify-center gap-2 text-xs text-slate-400">
        {idle ? null : failed ? (
          <>{info.error ?? "The analysis hit a problem."}</>
        ) : working ? (
          <>
            <Loader2 size={13} className="animate-spin" aria-hidden /> Analysing your answers… {step}
          </>
        ) : (
          <>Your answers are analysed.</>
        )}
      </p>

      {next ? (
        <div className="mt-4 rounded-xl border border-indigo-400/25 bg-indigo-500/10 p-3 text-left">
          <p className="text-[10px] font-bold uppercase tracking-wider text-indigo-200">Next</p>
          <p className="mt-0.5 text-sm font-bold text-white">
            {ROUND_LABEL[next.type]} · {next.timeBoxMin} min
          </p>
          <p className="text-xs text-slate-300">{WORKSPACE_NOTE[next.workspace.kind]}</p>
          <div className="mt-3 flex items-center gap-2">
            <button type="button" onClick={onStart} disabled={skipping} className="inline-flex h-10 min-w-0 flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 text-sm font-semibold text-onaccent hover:brightness-110 disabled:opacity-60">
              <Play size={15} aria-hidden /> Start now
            </button>
            <ActionMenu
              label="More choices"
              className="!h-10 !w-10 border-white/10"
              items={[
                { label: "Skip this round", icon: <SkipForward size={15} />, onClick: () => void skip(), tone: "danger" },
                { label: "Leave and carry on later", icon: <LogOut size={15} />, onClick: () => router.push("/interview") },
              ]}
            />
          </div>
          <div className="mt-3 border-t border-white/10 pt-3">
            {leftSec === null ? (
              <button type="button" onClick={() => setLeftSec(BREAK_SEC)} className="inline-flex items-center gap-2 text-xs font-semibold text-slate-300 hover:text-white">
                <Coffee size={14} aria-hidden /> Take a 5-minute break
              </button>
            ) : (
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className={`inline-flex items-center gap-2 font-semibold tabular-nums ${leftSec === 0 ? "text-emerald-300" : "text-slate-200"}`}>
                  <Timer size={14} aria-hidden /> {leftSec === 0 ? "Break over. Start when you are ready." : `Break: ${fmt(leftSec)}`}
                </span>
                <button type="button" onClick={() => setLeftSec(null)} className="font-semibold text-slate-400 hover:text-white">
                  {leftSec === 0 ? "Clear" : "Cancel"}
                </button>
              </div>
            )}
          </div>
          {error && (
            <p role="alert" className="mt-2 text-xs text-rose-300">
              {error}
            </p>
          )}
        </div>
      ) : (
        <div className="mt-4 space-y-2">
          <Link href={`/interview/${n}`} className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 text-sm font-semibold text-onaccent hover:brightness-110">
            See your report <ArrowRight size={15} aria-hidden />
          </Link>
          <Link href="/interview" className="inline-flex h-10 w-full items-center justify-center rounded-xl border border-white/10 bg-white/[0.05] text-sm font-semibold text-slate-100 hover:bg-white/[0.09]">
            Back to Interview
          </Link>
        </div>
      )}
    </div>
  );
}
