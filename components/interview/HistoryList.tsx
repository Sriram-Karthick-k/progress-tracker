"use client";

// The finished interviews, newest first, each as a card: the overall score as a ring, what it was, the verdict, a chip per
// round with its own score, and a few delivery numbers. The whole card opens the report. The "..." menu is always visible
// (a hover-only control cannot be found on a phone); deleting asks first, in the card itself.

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ExternalLink, Loader2, Trash2 } from "lucide-react";
import { ActionMenu } from "@/components/ui/ActionMenu";
import { ScoreRing } from "./report/ScoreRing";
import { VERDICT_STYLE } from "./report/style";
import { PRESET_LABEL } from "@/lib/interview/interviewBuild";
import { ROUND_LABEL, VERDICT_LABEL, verdictFor, type LoopSummary } from "@/lib/interview/interviewTypes";
import { Button, LoadMore, useInfinite } from "@/components/ui";

const when = (l: LoopSummary) => new Intl.DateTimeFormat(undefined, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(new Date(l.finishedAt ?? l.createdAt));
const MUTED_CHIP = "border-white/10 bg-white/[0.04] text-slate-400";

/** One round as a chip: the kind and its score, coloured like the verdict that score would get, and the words say the same. */
function RoundChip({ r }: { r: LoopSummary["rounds"][number] }) {
  const label = r.type === "final" ? "Final" : ROUND_LABEL[r.type];
  const skipped = r.status === "skipped";
  const tone = r.score !== null ? VERDICT_STYLE[verdictFor(r.score)].chip : MUTED_CHIP;
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-2xs font-semibold ${tone}`} title={r.title && r.title !== "Hidden until the report" ? r.title : undefined}>
      {label}
      <span className="font-bold">{skipped ? "skipped" : r.score !== null ? r.score : "not scored"}</span>
    </span>
  );
}

function Row({ l, canDelete, onDelete }: { l: LoopSummary; canDelete: boolean; onDelete: (n: number) => Promise<string | null> }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const href = `/interview/${l.n}`;
  const finished = l.status === "done" && l.overall !== null && l.verdict !== null;
  const title = l.company ?? PRESET_LABEL[l.preset];
  const hasVoice = !!l.metrics.wpmMedian && l.metrics.wpmMedian > 0;

  async function remove() {
    setBusy(true);
    setError(await onDelete(l.n));
    setBusy(false);
  }

  return (
    <li className="lift relative rounded-2xl border border-white/10 bg-white/[0.03] p-3.5 hover:border-white/20 hover:bg-white/[0.05]">
      <div className="flex items-start gap-3 sm:gap-4">
        <div className="grid w-14 shrink-0 place-items-center">
          {finished ? (
            <ScoreRing score={l.overall!} verdict={l.verdict!} size={56} showVerdict={false} />
          ) : l.status === "analyzing" ? (
            <span className="grid h-14 w-14 place-items-center rounded-full border border-indigo-400/30 bg-indigo-500/10 text-indigo-200" role="img" aria-label="The report is being written">
              <Loader2 size={22} className="animate-spin" aria-hidden />
            </span>
          ) : (
            <span className="grid h-14 w-14 place-items-center rounded-full border border-dashed border-white/15 text-lg font-bold text-slate-500" role="img" aria-label="No score">
              —
            </span>
          )}
        </div>

        <div className="min-w-0 flex-1 md:grid md:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)] md:items-center md:gap-6">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <h3 className="min-w-0 truncate text-base font-bold text-white">
                <Link href={href} className="after:absolute after:inset-0 after:rounded-2xl focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-indigo-400/60">
                  {title}
                </Link>
              </h3>
              {finished && <span className={`rounded-full border px-2 py-0.5 text-2xs font-bold ${VERDICT_STYLE[l.verdict!].chip}`}>{VERDICT_LABEL[l.verdict!]}</span>}
              {l.status === "analyzing" && <span className="rounded-full border border-indigo-400/30 bg-indigo-500/10 px-2 py-0.5 text-2xs font-bold text-indigo-200">Writing the report</span>}
              {l.status === "abandoned" && <span className={`rounded-full border px-2 py-0.5 text-2xs font-bold ${MUTED_CHIP}`}>Ended early</span>}
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              #{l.n} · {when(l)}
              {l.company ? ` · ${PRESET_LABEL[l.preset]}` : ""}
            </p>
          </div>
          <div className="min-w-0">
            <div className="mt-2.5 flex flex-wrap gap-1.5 md:mt-0">
              {l.rounds.map((r, i) => (
                <RoundChip key={i} r={r} />
              ))}
            </div>
            {finished && hasVoice && (
              <p className="mt-2 text-xs text-slate-400">
                {l.metrics.wpmMedian} words a minute
                {l.metrics.fillerPer100 !== null ? ` · ${l.metrics.fillerPer100} fillers per 100 words` : ""}
                {l.metrics.confidentShare !== null ? ` · ${Math.round(l.metrics.confidentShare * 100)}% confident` : ""}
              </p>
            )}
          </div>
        </div>

        <div className="relative z-10 -mr-1 -mt-1 shrink-0">
          <ActionMenu
            label={`Actions for interview ${l.n}`}
            items={[
              { label: finished ? "Open report" : "Open", icon: <ExternalLink size={15} />, onClick: () => router.push(href) },
              ...(canDelete ? [{ label: "Delete…", icon: <Trash2 size={15} />, tone: "danger" as const, onClick: () => setConfirming(true), disabled: l.status === "analyzing" }] : []),
            ]}
          />
        </div>
      </div>

      {confirming && (
        <div role="alertdialog" aria-label={`Delete interview ${l.n}`} className="relative z-10 mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-400/30 bg-rose-500/10 p-3">
          <p className="min-w-0 text-xs text-rose-100">Delete interview #{l.n}, its recordings and its report note? This cannot be undone.</p>
          <span className="flex items-center rounded-lg border border-rose-300/30 p-0.5" role="group" aria-label="Confirm delete">
            <Button variant="ghost" size="sm" onClick={() => { setConfirming(false); setError(null); }} disabled={busy}>
              Keep it
            </Button>
            <Button variant="ghost" size="sm" onClick={() => void remove()} disabled={busy}>
              {busy ? <Loader2 size={13} className="animate-spin" aria-hidden /> : <Trash2 size={13} aria-hidden />} Delete
            </Button>
          </span>
          {error && (
            <p role="alert" className="w-full text-xs text-rose-200">
              {error}
            </p>
          )}
        </div>
      )}
    </li>
  );
}

export function HistoryList({ loops, canDelete, onDeleted }: { loops: LoopSummary[]; canDelete: boolean; onDeleted: (n: number) => void }) {
  const feed = useInfinite(loops.length, 6); // the newest few; older ones arrive as you scroll
  async function remove(n: number): Promise<string | null> {
    try {
      const res = await fetch(`/api/interview/${n}`, { method: "DELETE" });
      if (!res.ok) return ((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? "The interview could not be deleted.";
      onDeleted(n);
      return null;
    } catch {
      return "The interview could not be deleted. Is the app still running?";
    }
  }
  return (
    <>
      <ul className="stagger mt-2 space-y-3">
        {loops.slice(0, feed.shown).map((l) => (
          <Row key={l.n} l={l} canDelete={canDelete} onDelete={remove} />
        ))}
      </ul>
      <LoadMore more={feed.more} shown={feed.shown} total={loops.length} sentinel={feed.sentinel} onMore={feed.showMore} />
    </>
  );
}
