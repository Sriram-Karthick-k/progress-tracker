"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronDown, ExternalLink, EyeOff, MessageSquareText, Youtube } from "lucide-react";
import { StatusToggle } from "../progress/StatusToggle";
import { ConfidenceStars } from "../progress/ConfidenceStars";
import { RevisitFlag } from "../progress/RevisitFlag";
import { Badge, IconButton, buttonClass } from "@/components/ui";
import { DIFF_TEXT } from "@/lib/progress/status";
import { ProblemDef } from "@/lib/problems/seed-data";

// One problem as one calm line: its number, its title, its level and pattern, and your progress on it. Everything else (the one-line
// idea, the group, the companies, the help links) opens under it with the chevron, so a list of 470 reads like a list and not a wall.
//
// `blind`: the problem is in a practice session that is not finished yet, so nothing that says what kind of problem it is
// (pattern, hint, group) is shown until it is solved. `sessions`: the practice sessions it is in.
export function ProblemRow({ p, sessions = [], blind = false }: { p: ProblemDef; sessions?: number[]; blind?: boolean }) {
  const [open, setOpen] = useState(false);
  const companies = p.companies.split(",").map((s) => s.trim()).filter(Boolean);
  // deterministic help links (no per-problem curation needed)
  const solutionsUrl = `${p.url.replace(/\/?$/, "/")}solutions/`;
  const videoUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(`${p.title} leetcode ${p.lcNumber}`)}`;
  const group = p.group && !blind && !p.group.startsWith("Practice ") ? p.group : "";

  return (
    <div className="border-b border-white/[0.06] px-4 py-3 transition-colors last:border-b-0 hover:bg-white/[0.02] sm:px-5">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <div className="w-10 shrink-0 pt-0.5 text-sm tabular-nums text-slate-500">{p.lcNumber}</div>
          <div className="min-w-0 flex-1">
            <Link href={p.url} target="_blank" rel="noopener noreferrer" className="group inline-flex max-w-full items-center gap-1.5 font-medium text-slate-100 transition-colors hover:text-indigo-300">
              <span className="truncate">{p.title}</span>
              <ExternalLink size={13} className="shrink-0 text-slate-600 transition-colors group-hover:text-indigo-300" aria-hidden />
            </Link>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
              <span className="font-semibold" style={{ color: DIFF_TEXT[p.difficulty] }}>
                {p.difficulty}
              </span>
              {blind ? (
                <span className="inline-flex items-center gap-1 text-slate-500" title="Practice problem: its pattern is shown once you solve it">
                  <EyeOff size={12} aria-hidden /> Pattern hidden
                </span>
              ) : (
                p.pattern !== "Practice" && <span className="text-slate-400">{p.pattern}</span>
              )}
              {sessions.map((n) => (
                <Link key={n} href={`/practice/${n}`} title="This problem is in a practice session">
                  <Badge tone="warning" className="transition-colors hover:border-amber-400/60">
                    Practice {n}
                  </Badge>
                </Link>
              ))}
            </div>
          </div>
        </div>

        {/* your progress on it: under the title on a phone (aligned with it), at the right on a wide screen */}
        <div className="flex items-center justify-between gap-3 pl-[3.25rem] sm:justify-end sm:gap-4 sm:pl-0">
          <ConfidenceStars id={p.id} />
          <StatusToggle id={p.id} />
          <RevisitFlag id={p.id} />
          <IconButton label={open ? "Hide details" : "Show details"} size="sm" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
            <ChevronDown size={16} className={`transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
          </IconButton>
        </div>
      </div>

      {open && (
        <div className="mt-3 space-y-3 pl-[3.25rem] sm:pl-[3.25rem]">
          {p.mechanic && !blind && <p className="text-sm leading-relaxed text-slate-300">{p.mechanic}</p>}
          {(group || (!blind && p.also.length > 0) || companies.length > 0) && (
            <div className="flex flex-wrap items-center gap-1.5">
              {group && <Badge tone="accent">{group}</Badge>}
              {!blind &&
                p.also.map((a) => (
                  <Badge key={a} title="Also drills this pattern">
                    also: {a}
                  </Badge>
                ))}
              {companies.map((c) => (
                <Badge key={c}>{c}</Badge>
              ))}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-4">
            <a href={solutionsUrl} target="_blank" rel="noopener noreferrer" className={buttonClass({ variant: "link", size: "sm" })}>
              <MessageSquareText size={14} aria-hidden /> Solutions
            </a>
            <a href={videoUrl} target="_blank" rel="noopener noreferrer" className={buttonClass({ variant: "link", size: "sm" })}>
              <Youtube size={14} aria-hidden /> Video
            </a>
          </div>
        </div>
      )}
    </div>
  );
}
