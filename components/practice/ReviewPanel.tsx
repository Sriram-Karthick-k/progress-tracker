"use client";

// "Ask Claude" on a MySQL, LLD or HLD task: it reads what you have saved for the task and says whether the approach is
// sound (POST /api/practice/review). A question is optional. Every answer is kept in the answers file, so the checks of a
// task are still here the next time it is opened. The page saves your work first (`flush`), so Claude reads what you see.

import { useEffect, useState } from "react";
import { ArrowRight, Check, ChevronDown, ChevronRight, Loader2, OctagonAlert, Sparkles, TriangleAlert } from "lucide-react";
import { Card } from "@/components/ui";
import type { Review, ReviewVerdict } from "@/lib/practiceAnswers";

const QUESTION_MAX = 600;

const VERDICT: Record<ReviewVerdict, { label: string; pill: string; Icon: typeof Check }> = {
  "on-track": { label: "On track", pill: "border-emerald-500/40 bg-emerald-500/10 text-emerald-300", Icon: Check },
  gaps: { label: "Has gaps", pill: "border-amber-500/40 bg-amber-500/10 text-amber-300", Icon: TriangleAlert },
  "off-track": { label: "Off track", pill: "border-rose-500/40 bg-rose-500/10 text-rose-300", Icon: OctagonAlert },
};

const when = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
};

function ReviewBody({ r, quiet }: { r: Review; quiet?: boolean }) {
  const v = VERDICT[r.verdict];
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-semibold ${v.pill}`}>
          <v.Icon size={12} /> {v.label}
        </span>
        {r.at && <span className="text-slate-500">{when(r.at)}</span>}
      </div>
      {r.question && <div className="mt-2 text-xs italic text-slate-400">You asked: {r.question}</div>}
      <p className={`mt-2 text-sm leading-relaxed ${quiet ? "text-slate-400" : "text-slate-200"}`}>{r.summary}</p>
      {r.good.length > 0 && (
        <div className="mt-3">
          <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-400">What works</div>
          <ul className="mt-1 space-y-1 text-sm text-slate-300">
            {r.good.map((g, i) => (
              <li key={i} className="flex gap-2">
                <Check size={14} className="mt-0.5 shrink-0 text-emerald-400" /> <span className="min-w-0 [overflow-wrap:anywhere]">{g}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {r.issues.length > 0 && (
        <div className="mt-3">
          <div className="text-[11px] font-bold uppercase tracking-wider text-amber-400">What to fix</div>
          <ul className="mt-1 space-y-1 text-sm text-slate-300">
            {r.issues.map((g, i) => (
              <li key={i} className="flex gap-2">
                <TriangleAlert size={14} className="mt-0.5 shrink-0 text-amber-400" /> <span className="min-w-0 [overflow-wrap:anywhere]">{g}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {r.next && (
        <div className="mt-3 flex gap-2 rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-sm text-slate-200">
          <ArrowRight size={14} className="mt-0.5 shrink-0 text-indigo-400" /> <span className="min-w-0 [overflow-wrap:anywhere]">{r.next}</span>
        </div>
      )}
    </div>
  );
}

export function ReviewPanel({
  session,
  q,
  reviews,
  onReviews,
  flush,
  empty,
  emptyHint,
  placeholder,
}: {
  session: number;
  q: string;
  reviews: Review[];
  /** Called with the task and all its reviews once a new one is kept. */
  onReviews: (q: string, reviews: Review[]) => void;
  /** Saves what is on the page, so Claude reads it. */
  flush: () => Promise<void>;
  /** Nothing is written yet: there is nothing to check. */
  empty: boolean;
  emptyHint: string;
  placeholder: string;
}) {
  const [available, setAvailable] = useState<boolean | null>(null);
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [seconds, setSeconds] = useState(0);
  const [showOlder, setShowOlder] = useState(false);

  useEffect(() => {
    let alive = true;
    fetch("/api/practice/review", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => alive && setAvailable(!!d.available))
      .catch(() => alive && setAvailable(false));
    return () => {
      alive = false;
    };
  }, []);
  useEffect(() => {
    if (!busy) return;
    setSeconds(0);
    const id = window.setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [busy]);

  async function ask() {
    if (busy || empty) return;
    setBusy(true);
    setError("");
    try {
      await flush();
      const r = await fetch("/api/practice/review", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ session, q, question }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) setError(d.error || "Could not get a review.");
      else {
        onReviews(q, d.reviews);
        setQuestion("");
      }
    } catch {
      setError("Could not reach the app.");
    } finally {
      setBusy(false);
    }
  }

  const latest = reviews[reviews.length - 1];
  const older = reviews.slice(0, -1).reverse();
  const off = available === false;
  const blocked = busy || empty || off;
  return (
    <Card className="p-4">
      <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-slate-500">
        <Sparkles size={14} className="text-indigo-400" /> Ask Claude
      </div>
      <p className="mt-1.5 text-xs text-slate-400">Claude reads what you have written for {q} and says whether your approach holds up. It points at problems; it does not hand over the answer.</p>
      <textarea
        value={question}
        onChange={(e) => setQuestion(e.target.value.slice(0, QUESTION_MAX))}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            void ask();
          }
        }}
        rows={2}
        aria-label="Your question for Claude"
        placeholder={placeholder}
        className="mt-3 w-full resize-y rounded-lg border border-white/10 bg-slate-950/60 px-3 py-2 text-sm text-slate-200 outline-none placeholder:text-slate-600 focus:border-indigo-400/60"
      />
      <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <span className="min-w-0 text-xs text-slate-500">
          {off ? "The claude command was not found on this PC." : empty ? emptyHint : busy ? `Claude is reading your work… ${seconds}s (about 20 to 60 seconds)` : "Optional: ask about something specific. Ctrl+Enter sends."}
        </span>
        <button
          onClick={ask}
          disabled={blocked}
          className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-indigo-500 px-4 text-sm font-semibold text-onaccent transition hover:bg-indigo-400 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />} {question.trim() ? "Ask Claude" : "Check my approach"}
        </button>
      </div>
      {error && <div className="mt-3 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-sm text-rose-200">{error}</div>}

      {latest && (
        <div className="mt-4 border-t border-white/10 pt-4">
          <ReviewBody r={latest} />
        </div>
      )}
      {older.length > 0 && (
        <div className="mt-4 border-t border-white/10 pt-3">
          <button onClick={() => setShowOlder((s) => !s)} aria-expanded={showOlder} className="flex items-center gap-1 text-xs font-semibold text-slate-400 transition hover:text-white">
            {showOlder ? <ChevronDown size={14} /> : <ChevronRight size={14} />} Earlier checks ({older.length})
          </button>
          {showOlder && (
            <div className="mt-3 space-y-4">
              {older.map((r, i) => (
                <div key={`${r.at}-${i}`} className="border-l-2 border-white/10 pl-3">
                  <ReviewBody r={r} quiet />
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
