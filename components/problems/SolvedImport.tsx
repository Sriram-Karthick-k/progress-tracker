"use client";

import { useEffect, useState } from "react";
import { Check, ClipboardCopy, X } from "lucide-react";
import { useProgress } from "@/components/progress/ProgressProvider";
import { applySolvedLedger } from "@/components/problems/solvedTracker";
import { CONSOLE_SNIPPET, COPY_COMMAND } from "@/lib/problems/leetcodeImport";

// The Import panel on the Problems page: reads the whole list of problems you solved on LeetCode into the solved ledger
// (lib/problems/leetcodeSolved.ts), which the practice draw never picks from. LeetCode only shows that list to a signed-in browser and
// the app never holds your login, so the list is read by a short snippet you run in your own leetcode.com tab; you paste its
// result here. Only problem numbers reach the app (app/api/leetcode/solved/route.ts).

type Summary = { total: number; updated: number; byHow: { import: number; sync: number; swap: number } };
type Outcome = { ok: true; found: number; added: number; total: number; marked: number } | { ok: false; error: string };

const btn = "inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-2.5 py-1 text-xs text-slate-300 transition hover:border-indigo-400/50 hover:text-white disabled:opacity-40";

export function SolvedImport({ onClose }: { onClose: () => void }) {
  const { backfillDone } = useProgress();
  const [summary, setSummary] = useState<Summary | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);

  useEffect(() => {
    fetch("/api/leetcode/solved", { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => j?.ok && setSummary(j))
      .catch(() => {});
  }, [outcome]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(CONSOLE_SNIPPET);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      /* the snippet is on screen: it can be selected by hand */
    }
  }

  async function run() {
    setBusy(true);
    setOutcome(null);
    try {
      const res = await fetch("/api/leetcode/solved", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }) });
      const j = await res.json().catch(() => ({}));
      if (res.ok && j.ok) {
        const marked = await applySolvedLedger(backfillDone); // the problems this app lists become Done in the tracker, quietly
        setOutcome({ ok: true, found: j.found, added: j.added, total: j.total, marked });
        setText("");
      } else setOutcome({ ok: false, error: j.error || `The import failed (HTTP ${res.status}).` });
    } catch {
      setOutcome({ ok: false, error: "Could not reach the app server." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-xl border border-white/10 bg-white/[0.03] p-4 text-xs text-slate-300" aria-label="Import your solved LeetCode problems" data-testid="solved-import">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold text-white">Import everything you have solved on LeetCode</h2>
          <p className="mt-1 text-slate-400">
            LeetCode shows only your last 20 accepted submissions to anyone else, so practice sessions can still pick a problem you solved long ago. Import the full list once and they never will.
            {summary && summary.total > 0 && (
              <>
                {" "}
                <span className="text-slate-300">
                  Known now: {summary.total} problems ({summary.byHow.import} imported, {summary.byHow.sync} seen on sync, {summary.byHow.swap} swapped out).
                </span>
              </>
            )}
          </p>
        </div>
        <button onClick={onClose} aria-label="Close" className="grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-white/10 text-slate-500 transition hover:border-white/25 hover:text-white">
          <X size={14} />
        </button>
      </div>

      <ol className="mt-3 list-decimal space-y-3 pl-5 marker:text-slate-500">
        <li>
          Open <span className="text-slate-100">leetcode.com</span> in this browser, signed in, press F12 and open the Console tab.
        </li>
        <li>
          <div className="flex flex-wrap items-center gap-2">
            <span>Paste and run this snippet (Chrome asks you to type allow pasting first). It takes a few seconds:</span>
            <button onClick={copy} className={btn}>
              {copied ? <Check size={12} className="text-emerald-400" /> : <ClipboardCopy size={12} />} {copied ? "Copied" : "Copy snippet"}
            </button>
          </div>
          <pre className="mt-2 max-h-28 overflow-auto rounded-lg border border-white/10 bg-slate-950 p-2.5 text-2xs leading-relaxed text-slate-400">{CONSOLE_SNIPPET}</pre>
          <p className="mt-1.5 text-slate-500">
            It runs in your own tab with your own login and copies a list of problem numbers. Nothing else leaves the browser. If it says <span className="text-slate-300">Now run this one line</span>, run{" "}
            <code className="rounded bg-slate-950 px-1.5 py-0.5 text-slate-200">{COPY_COMMAND}</code> as a second command.
          </p>
        </li>
        <li>
          <label htmlFor="solved-paste" className="block">
            Paste what it copied:
          </label>
          <textarea
            id="solved-paste"
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={3}
            placeholder='{"leetcodeProgress":[[1,"SOLVED"],[2,"SOLVED"], ...]}   (a plain list of numbers works too)'
            className="mt-1.5 w-full resize-y rounded-lg border border-white/10 bg-slate-950 p-2.5 font-mono text-2xs text-slate-100 outline-none placeholder:text-slate-600 focus:border-indigo-400/60"
          />
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <button onClick={run} disabled={busy || !text.trim()} className={btn}>
              {busy ? "Importing…" : "Import"}
            </button>
            <span aria-live="polite" className={outcome?.ok === false ? "text-amber-300" : "text-emerald-400"}>
              {outcome?.ok === true && `Found ${outcome.found} solved problems: ${outcome.added} new, ${outcome.total} known now. ${outcome.marked ? `${outcome.marked} marked Done in your tracker.` : "Your tracker already had them."}`}
              {outcome?.ok === false && outcome.error}
            </span>
          </div>
        </li>
      </ol>
    </section>
  );
}
