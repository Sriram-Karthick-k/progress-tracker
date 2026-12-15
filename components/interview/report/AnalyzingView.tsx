"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, Check, Loader2 } from "lucide-react";
import { useAnalysis, type AnalysisInfo } from "./useAnalysis";

const STEPS: { id: NonNullable<AnalysisInfo["step"]>; label: string }[] = [
  { id: "delivery", label: "Counting pace, pauses and fillers" },
  { id: "affect", label: "Reading how you came across" },
  { id: "rubric", label: "Scoring each part of the round" },
  { id: "report", label: "Writing the report" },
];

/**
 * The page of an interview whose rounds are over but whose report is not ready. It follows the job, and when the job was
 * lost (the server restarted while it ran) it starts again with what is still waiting.
 */
export function AnalyzingView({ n }: { n: number }) {
  const router = useRouter();
  const refreshed = useRef(0);
  const resumed = useRef(false);
  const [stuck, setStuck] = useState(false);
  const analysis = useAnalysis(n, true, (j) => {
    if (j.status === "failed" || refreshed.current >= 1) return setStuck(true);
    refreshed.current++;
    router.refresh();
  });
  const { info } = analysis;

  useEffect(() => {
    if (info.status === "idle" && !resumed.current) {
      resumed.current = true;
      void analysis.start();
    }
  }, [info.status, analysis]);

  const at = info.step ? STEPS.findIndex((s) => s.id === info.step) : -1;
  const failed = info.status === "failed" || stuck;
  return (
    <div className="grid min-h-[60vh] place-items-center px-6 py-10">
      <div className="w-full max-w-sm">
        <div className="text-center">
          <div className={`mx-auto grid h-12 w-12 place-items-center rounded-2xl border border-white/10 bg-white/[0.04] ${failed ? "text-amber-300" : "text-indigo-300"}`}>
            {failed ? <AlertTriangle size={22} aria-hidden /> : <Loader2 size={22} className="animate-spin" aria-hidden />}
          </div>
          <h1 className="mt-4 text-lg font-bold text-white">{failed ? "The report is not ready" : "Analysing your answers…"}</h1>
          <p className="mt-1 text-sm text-slate-400">{failed ? (info.error ?? "Something went wrong while writing the report.") : "This takes a minute or two. You can leave this page; it carries on."}</p>
        </div>

        {!failed && (
          <ol className="mt-6 space-y-2.5" aria-live="polite">
            {STEPS.map((s, i) => (
              <li key={s.id} className={`flex items-center gap-2.5 text-sm ${i < at ? "text-slate-300" : i === at ? "font-semibold text-white" : "text-slate-500"}`}>
                <span className="grid h-5 w-5 shrink-0 place-items-center">
                  {i < at ? <Check size={16} className="text-emerald-400" aria-hidden /> : i === at ? <Loader2 size={14} className="animate-spin text-indigo-300" aria-hidden /> : <span className="h-1.5 w-1.5 rounded-full bg-slate-600" />}
                </span>
                {s.label}
              </li>
            ))}
          </ol>
        )}

        <div className="mt-6 flex justify-center gap-2">
          {failed && (
            <button
              type="button"
              onClick={() => {
                setStuck(false);
                refreshed.current = 0;
                void analysis.start();
              }}
              className="inline-flex h-10 items-center rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 px-5 text-sm font-semibold text-onaccent hover:brightness-110"
            >
              Try again
            </button>
          )}
          <Link href="/interview" className="inline-flex h-10 items-center rounded-xl border border-white/10 bg-white/[0.04] px-4 text-sm font-semibold text-slate-200 hover:bg-white/[0.08]">
            Back to Interview
          </Link>
        </div>
      </div>
    </div>
  );
}
