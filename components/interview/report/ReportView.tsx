"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, BookOpen, Loader2, RefreshCw } from "lucide-react";
import { ActionMenu } from "@/components/ActionMenu";
import { Card, PageHeader, SectionTitle } from "@/components/ui";
import { ROUND_LABEL, VERDICT_LABEL, type AffectLabel, type PublicLoop, type PublicRound } from "@/lib/interviewTypes";
import { roundWork, workSummary } from "@/lib/interviewWork";
import { DeliveryPanel } from "./DeliveryPanel";
import { EmotionStrip } from "./EmotionStrip";
import { MomentsList } from "./MomentsList";
import { RubricBars } from "./RubricBars";
import { ScoreRing } from "./ScoreRing";
import { TranscriptViewer } from "./TranscriptViewer";
import { useAnalysis } from "./useAnalysis";
import { WorkSection } from "./WorkSection";
import { VERDICT_STYLE } from "./style";

type Tab = "all" | number;

const played = (r: PublicRound) => r.status === "done" || r.status === "break";
/** The date in the reader's own format. It is filled in after the page loads, so the server and the browser never disagree on it. */
function useDate(iso: string | null): string {
  const [text, setText] = useState("");
  useEffect(() => setText(iso ? new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : ""), [iso]);
  return text;
}

function List({ items, tone }: { items: string[]; tone: "good" | "work" }) {
  if (!items.length) return <p className="text-sm text-slate-400">Nothing to list.</p>;
  return (
    <ul className="space-y-2">
      {items.map((t, i) => (
        <li key={i} className="flex gap-2.5 text-sm leading-relaxed text-slate-200">
          <span aria-hidden className={`mt-2 h-1.5 w-1.5 shrink-0 rounded-full ${tone === "good" ? "bg-emerald-400" : "bg-amber-400"}`} />
          {t}
        </li>
      ))}
    </ul>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Card className="p-5">
      <SectionTitle>{title}</SectionTitle>
      {children}
    </Card>
  );
}

/** The report of a finished interview: the verdict first, then the parts, as one page or one tab per round. */
export function ReportView({ loop: initial, canEdit }: { loop: PublicLoop; canEdit: boolean }) {
  const [loop, setLoop] = useState(initial);
  const rounds = useMemo(() => loop.rounds.filter(played), [loop.rounds]);
  const [tab, setTab] = useState<Tab>(rounds.length > 1 ? "all" : (rounds[0]?.i ?? 0));
  const [notice, setNotice] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const report = loop.report;
  const date = useDate(loop.finishedAt ?? loop.createdAt);

  const analysis = useAnalysis(loop.n, false, async (j) => {
    if (j.status === "done") {
      const res = await fetch(`/api/interview/${loop.n}`, { cache: "no-store" }).catch(() => null);
      if (res?.ok) setLoop((await res.json()) as PublicLoop);
      setNotice(null);
    } else setNotice(j.error ?? "The analysis did not finish.");
  });

  async function reanalyze(round: number | null) {
    setNotice(null);
    const problem = await analysis.start(round);
    if (problem) setNotice(problem);
  }

  // Writes the interview's Notebook folder again, even when the setting is off: for an interview from before each had a folder.
  async function saveToNotebook() {
    setNotice(null);
    setSaved(null);
    try {
      const res = await fetch(`/api/interview/${loop.n}/note`, { method: "POST" });
      const j = (await res.json().catch(() => null)) as { href?: string; error?: string } | null;
      if (!res.ok || !j?.href) setNotice(j?.error ?? "The notes could not be saved.");
      else setSaved(j.href);
    } catch {
      setNotice("The notes could not be saved.");
    }
  }

  // The correction goes to the server, which answers with the whole loop and its report counted again.
  async function override(round: number, k: number, label: AffectLabel | null): Promise<string | null> {
    try {
      const res = await fetch(`/api/interview/${loop.n}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "override", round, k, label }) });
      const j = (await res.json().catch(() => null)) as (PublicLoop & { error?: string }) | null;
      if (!res.ok || !j) return j?.error ?? "The correction could not be saved.";
      setLoop(j);
      return null;
    } catch {
      return "The correction could not be saved.";
    }
  }

  const round = typeof tab === "number" ? rounds.find((r) => r.i === tab) : undefined;
  const menu = canEdit
    ? [
        { label: "Analyse everything again", icon: <RefreshCw size={15} />, onClick: () => void reanalyze(null), disabled: analysis.running },
        ...(round ? [{ label: `Analyse round ${round.i + 1} again`, icon: <RefreshCw size={15} />, onClick: () => void reanalyze(round.i), disabled: analysis.running }] : []),
        { label: "Save to Notebook", icon: <BookOpen size={15} />, onClick: () => void saveToNotebook() },
      ]
    : [];
  const subtitle = [date, rounds.map((r) => ROUND_LABEL[r.type]).join(" · ")].filter(Boolean).join(" · ");
  const moods = (r: PublicRound) => new Map(r.affect.map((a) => [a.k, a.override ?? a.label] as const));
  const timeline = (report?.emotion.timeline ?? []).filter((p) => round === undefined || p.round === round.i);
  const moments = (report?.emotion.moments ?? []).filter((m) => round === undefined || m.round === round.i);
  const strengths = (round ? [round] : rounds).flatMap((r) => r.score?.strengths ?? []).slice(0, 5);
  const improvements = (round ? [round] : rounds).flatMap((r) => r.score?.improvements ?? []).slice(0, 5);
  const delivery = round?.metrics ?? report?.delivery ?? null;

  return (
    <div className="max-w-5xl px-4 py-6 sm:px-6 lg:px-10 lg:py-8">
      <Link href="/interview" className="mb-3 inline-flex min-h-[36px] items-center gap-1.5 text-sm font-medium text-slate-400 hover:text-white">
        <ArrowLeft size={15} aria-hidden /> Interview
      </Link>
      <PageHeader title={`Interview ${loop.n}`} subtitle={subtitle} actions={menu.length ? <ActionMenu items={menu} label="More actions" /> : undefined} />

      {(analysis.running || notice) && (
        <div role="status" className={`mb-5 flex items-center gap-2.5 rounded-xl border p-3.5 text-sm ${notice ? "border-rose-400/30 bg-rose-500/10 text-rose-200" : "border-indigo-400/25 bg-indigo-500/10 text-indigo-100"}`}>
          {!notice && <Loader2 size={16} className="animate-spin" aria-hidden />}
          {notice ?? "Analysing again… the page updates when it is done."}
        </div>
      )}

      {saved && (
        <div role="status" className="mb-5 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-emerald-400/25 bg-emerald-500/10 p-3.5 text-sm text-emerald-100">
          Saved: the report and a file for each round, in one folder.
          <Link href={saved} className="font-bold underline">
            Open in Notebook
          </Link>
        </div>
      )}

      {!report ? (
        <Card className="p-6 text-sm text-slate-300">There is no report for this interview yet. Use the menu to analyse it again.</Card>
      ) : (
        <div className="space-y-5">
          <Card className="p-5 sm:p-6">
            <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-start sm:gap-7">
              <ScoreRing score={report.overall} verdict={report.verdict} size={128} />
              <div className="min-w-0 flex-1">
                <h2 className="text-lg font-bold text-white">{VERDICT_LABEL[report.verdict]}</h2>
                <p className="mt-2 text-sm leading-relaxed text-slate-300">{report.summary}</p>
                <div className="mt-4">
                  <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">Next three things to practise</div>
                  <ol className="space-y-2">
                    {report.actions.map((a, i) => (
                      <li key={i} className="flex gap-2.5 text-sm text-slate-200">
                        <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-indigo-500/20 text-[11px] font-bold text-indigo-200">{i + 1}</span>
                        {a}
                      </li>
                    ))}
                  </ol>
                </div>
              </div>
            </div>
          </Card>

          {rounds.length > 1 && (
            <div role="tablist" aria-label="Rounds" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
              {([{ id: "all" as Tab, label: "All rounds" }, ...rounds.map((r) => ({ id: r.i as Tab, label: `${r.i + 1}. ${ROUND_LABEL[r.type]}` }))]).map((t) => (
                <button
                  key={String(t.id)}
                  role="tab"
                  type="button"
                  aria-selected={tab === t.id}
                  onClick={() => setTab(t.id)}
                  className={`min-h-[40px] shrink-0 rounded-full border px-4 text-sm font-semibold transition ${tab === t.id ? "border-indigo-400/40 bg-indigo-500/20 text-white" : "border-white/10 bg-white/[0.03] text-slate-300 hover:text-white"}`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          )}

          {tab === "all" && rounds.length > 1 && (
            <Section title="Rounds">
              <ul className="divide-y divide-white/10">
                {rounds.map((r) => (
                  <li key={r.i}>
                    <button type="button" onClick={() => setTab(r.i)} className="flex min-h-[52px] w-full items-center gap-3 py-2 text-left">
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-semibold text-white">{`${r.i + 1}. ${ROUND_LABEL[r.type]}`}</span>
                        <span className="block truncate text-xs text-slate-400">{[r.topic.title, workSummary(roundWork(r))].filter(Boolean).join(" · ")}</span>
                      </span>
                      {r.score ? (
                        <>
                          <span className={`hidden rounded-full border px-2.5 py-0.5 text-xs font-bold sm:inline ${VERDICT_STYLE[r.score.verdict].chip}`}>{VERDICT_LABEL[r.score.verdict]}</span>
                          <span className="w-10 text-right text-lg font-bold tabular-nums text-white">{r.score.overall}</span>
                        </>
                      ) : (
                        <span className="text-xs text-amber-300">Not scored</span>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            </Section>
          )}

          {round && (
            <>
              <Card className="p-5">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                  {round.score && <ScoreRing score={round.score.overall} verdict={round.score.verdict} size={96} />}
                  <div className="min-w-0 flex-1">
                    <h2 className="text-base font-bold text-white">{`Round ${round.i + 1}: ${ROUND_LABEL[round.type]}`}</h2>
                    {round.topic.title && <p className="mt-0.5 text-sm text-slate-300">{round.topic.title}</p>}
                    <p className="mt-1 text-xs text-slate-400">
                      {Math.max(1, Math.round(round.elapsedSec / 60))} of {round.timeBoxMin} minutes · {round.hintsUsed} {round.hintsUsed === 1 ? "hint" : "hints"} asked
                    </p>
                    {round.analysis === "failed" && (
                      <p role="alert" className="mt-3 rounded-lg border border-amber-400/30 bg-amber-500/10 p-2.5 text-xs text-amber-200">
                        Part of this round could not be analysed: {round.analysisError ?? "unknown reason"}
                        {canEdit && (
                          <button type="button" onClick={() => void reanalyze(round.i)} disabled={analysis.running} className="ml-2 font-bold underline disabled:opacity-50">
                            Try again
                          </button>
                        )}
                      </p>
                    )}
                  </div>
                </div>
              </Card>
              <WorkSection key={round.i} n={loop.n} round={round} />
              {round.score && (
                <Section title="Scores">
                  <RubricBars dimensions={round.score.dimensions} />
                </Section>
              )}
            </>
          )}

          {(strengths.length > 0 || improvements.length > 0) && (
            <div className="grid gap-5 md:grid-cols-2">
              <Section title="What went well">
                <List items={strengths} tone="good" />
              </Section>
              <Section title="Work on">
                <List items={improvements} tone="work" />
              </Section>
            </div>
          )}

          {delivery && (
            <Section title="How you delivered it">
              <DeliveryPanel delivery={delivery} />
            </Section>
          )}

          <Section title="How you came across">
            <EmotionStrip timeline={timeline} rounds={rounds.map((r) => ({ i: r.i, type: r.type }))} />
            {report.emotion.notes.length > 0 && tab === "all" && (
              <ul className="mt-4 space-y-1.5">
                {report.emotion.notes.map((t, i) => (
                  <li key={i} className="text-sm leading-relaxed text-slate-300">
                    {t}
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section title="Moments worth a look">
            <MomentsList moments={moments} rounds={rounds} onOverride={canEdit ? override : undefined} />
          </Section>

          {round && (
            <Section title="Transcript">
              <TranscriptViewer turns={round.turns} moods={moods(round)} />
            </Section>
          )}
        </div>
      )}
    </div>
  );
}
