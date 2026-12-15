import Link from "next/link";
import { ExternalLink, EyeOff, MessageSquareText, Youtube } from "lucide-react";
import { StatusToggle } from "./StatusToggle";
import { ConfidenceStars } from "./ConfidenceStars";
import { RevisitFlag } from "./RevisitFlag";
import { DIFF_TEXT } from "@/lib/status";
import { ProblemDef } from "@/lib/seed-data";

// `blind`: the problem is in a practice session that is not finished yet, so nothing that says what kind of
// problem it is (pattern, hint, group) is shown until it is solved. `sessions`: the practice sessions it is in.
export function ProblemRow({ p, sessions = [], blind = false }: { p: ProblemDef; sessions?: number[]; blind?: boolean }) {
  const companies = p.companies.split(",").map((s) => s.trim()).filter(Boolean);
  // deterministic help links (no per-problem curation needed)
  const solutionsUrl = `${p.url.replace(/\/?$/, "/")}solutions/`;
  const videoUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(`${p.title} leetcode ${p.lcNumber}`)}`;
  return (
    <div className="flex flex-col gap-2.5 border-b border-white/5 px-4 py-3.5 transition last:border-b-0 hover:bg-white/[0.02] sm:flex-row sm:items-center sm:gap-4">
      <div className="flex min-w-0 flex-1 items-start gap-3">
      <div className="w-9 shrink-0 pt-0.5 text-sm tabular-nums text-slate-500">{p.lcNumber}</div>

      <div className="min-w-0 flex-1">
        <Link
          href={p.url}
          target="_blank"
          rel="noopener noreferrer"
          className="group inline-flex items-center gap-1.5 font-medium text-slate-100 hover:text-indigo-300"
        >
          {p.title}
          <ExternalLink size={12} className="text-slate-600 group-hover:text-indigo-300" />
        </Link>
        {p.mechanic && !blind && (
          <div className="mt-0.5 text-sm text-slate-400">{p.mechanic}</div>
        )}
        <div className="mt-1 flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-bold" style={{ color: DIFF_TEXT[p.difficulty] }}>
            {p.difficulty}
          </span>
          <span className="text-slate-700">·</span>
          {blind ? (
            <span title="Practice problem: its pattern is shown once you solve it" className="inline-flex items-center gap-1 rounded border border-white/10 bg-white/[0.03] px-1.5 py-0.5 text-[11px] text-slate-500">
              <EyeOff size={11} /> pattern hidden
            </span>
          ) : (
            p.pattern !== "Practice" && (
              <span className="rounded border border-white/10 bg-white/[0.03] px-1.5 py-0.5 text-[11px] text-slate-400">
                {p.pattern}
              </span>
            )
          )}
          {sessions.map((n) => (
            <Link
              key={n}
              href={`/practice/${n}`}
              title="This problem is in a practice session"
              className="rounded border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[11px] font-medium text-amber-300 transition hover:border-amber-400/60"
            >
              Practice {n}
            </Link>
          ))}
          {p.group && !blind && !p.group.startsWith("Practice ") && (
            <span className="rounded border border-indigo-500/20 bg-indigo-500/[0.07] px-1.5 py-0.5 text-[11px] text-indigo-300/80">
              {p.group}
            </span>
          )}
          {!blind && p.also.map((a) => (
            <span
              key={a}
              title="Also drills this pattern"
              className="rounded border border-white/10 bg-white/[0.03] px-1.5 py-0.5 text-[11px] text-slate-500"
            >
              also: {a}
            </span>
          ))}
          {companies.map((c) => (
            <span
              key={c}
              className="rounded border border-white/10 bg-white/[0.03] px-1.5 py-0.5 text-[11px] text-slate-500"
            >
              {c}
            </span>
          ))}
        </div>
        <div className="mt-1.5 flex flex-wrap items-center gap-3">
          <a
            href={solutionsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[11px] text-slate-500 transition hover:text-indigo-300"
          >
            <MessageSquareText size={12} /> Solutions
          </a>
          <a
            href={videoUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[11px] text-slate-500 transition hover:text-rose-300"
          >
            <Youtube size={12} /> Video
          </a>
        </div>
      </div>
      </div>

      {/* your progress on it: under the title on a phone (aligned with it), at the right on a wide screen */}
      <div className="flex items-center justify-between gap-3 pl-12 sm:justify-end sm:gap-4 sm:pl-0">
        <ConfidenceStars id={p.id} />
        <StatusToggle id={p.id} />
        <RevisitFlag id={p.id} />
      </div>
    </div>
  );
}
