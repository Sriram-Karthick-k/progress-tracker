"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft, CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, Clock, ListChecks, Trophy } from "lucide-react";
import { formatTimeBox, type Session } from "@/lib/practiceParse";
import { SessionActions } from "./SessionActions";

const chip = "inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-xs font-medium text-slate-300";

/**
 * The top of a session page (DSA and MySQL share it): a quiet bar with the way back and the previous / next session,
 * then the title with its facts as chips, and the actions for the whole session beside it (below it on a phone).
 */
export function SessionHeader({ session, kindLabel, accent, prev, next, children }: { session: Session; kindLabel: string; accent: string; prev: number | null; next: number | null; children?: ReactNode }) {
  const pager = "grid h-9 w-9 place-items-center rounded-lg border border-white/10 text-slate-300 transition hover:border-white/25 hover:text-white";
  const off = "pointer-events-none opacity-30";
  return (
    <header className="mb-6">
      <div className="mb-4 flex items-center justify-between gap-3">
        <Link href="/practice" className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-400 transition hover:text-white">
          <ArrowLeft size={15} /> Practice
        </Link>
        <nav aria-label="Other sessions" className="flex items-center gap-1.5">
          <Link href={prev !== null ? `/practice/${prev}` : "#"} aria-label={prev !== null ? `Practice ${prev}` : "No earlier session"} title={prev !== null ? `Practice ${prev}` : undefined} aria-disabled={prev === null} className={`${pager} ${prev === null ? off : ""}`}>
            <ChevronLeft size={17} />
          </Link>
          <Link href={next !== null ? `/practice/${next}` : "#"} aria-label={next !== null ? `Practice ${next}` : "No later session"} title={next !== null ? `Practice ${next}` : undefined} aria-disabled={next === null} className={`${pager} ${next === null ? off : ""}`}>
            <ChevronRight size={17} />
          </Link>
        </nav>
      </div>

      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className={`text-[11px] font-bold uppercase tracking-wider ${accent}`}>
            Practice {session.n} · {kindLabel}
          </div>
          <h1 className="mt-1 text-2xl font-bold leading-tight tracking-tight text-white">{session.title}</h1>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {session.day && (
              <span className={chip}>
                <CalendarDays size={13} /> {session.day}
              </span>
            )}
            <span className={chip}>
              <ListChecks size={13} /> {session.items.length} {session.kind === "dsa" ? "problems" : "tasks"}
            </span>
            <span className={chip}>
              <Trophy size={13} /> {session.totalPoints} points
            </span>
            <span className={chip}>
              <Clock size={13} /> {session.timeBoxMinutes ? formatTimeBox(session.timeBoxMinutes) : "untimed"}
            </span>
            {session.completedOn && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1 text-xs font-semibold text-emerald-400">
                <CheckCircle2 size={13} /> Completed {session.completedOn}
              </span>
            )}
            {children}
          </div>
        </div>
        <div className="sm:shrink-0">
          <SessionActions n={session.n} title={session.title} completed={!!session.completedOn} variant="page" />
        </div>
      </div>
    </header>
  );
}
