"use client";

import { useEffect, useRef } from "react";
import { X } from "lucide-react";

export type TranscriptLine = { who: "interviewer" | "me"; text: string };

/** What is being said right now and is not a line yet: the interviewer's reply as the voice reaches it (null: not talking), and my words so far. */
export type LiveLines = { interviewer: string | null; me: string };

function Caret() {
  return <span aria-hidden className="ml-0.5 inline-block h-3.5 w-[2px] translate-y-0.5 animate-pulse bg-indigo-300 motion-reduce:animate-none" />;
}

/**
 * The whole conversation so far, with what is being said right now at the end, growing as it is said. Closed by default
 * (watching your own words while you think is distracting); T opens it.
 */
export function TranscriptDrawer({ open, onClose, lines, live, name }: { open: boolean; onClose: () => void; lines: TranscriptLine[]; live: LiveLines; name: string }) {
  const end = useRef<HTMLDivElement>(null);
  const growth = (live.interviewer?.length ?? -1) + live.me.length;
  useEffect(() => {
    if (open) end.current?.scrollIntoView({ block: "end" });
  }, [open, lines.length, growth]);
  if (!open) return null;
  const nothing = lines.length === 0 && live.interviewer === null && !live.me;
  return (
    <section aria-label="Transcript" className="absolute inset-0 z-10 flex flex-col rounded-2xl border border-white/10 bg-slate-950/95 backdrop-blur">
      <header className="flex items-center justify-between border-b border-white/10 px-4 py-3">
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">Transcript</h3>
        <button type="button" onClick={onClose} aria-label="Close transcript (T)" className="grid h-8 w-8 place-items-center rounded-lg text-slate-400 transition hover:bg-white/[0.06] hover:text-white">
          <X size={16} />
        </button>
      </header>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3">
        {nothing && <p className="text-sm text-slate-500">Nothing has been said yet.</p>}
        {lines.map((l, i) => (
          <div key={i} className={l.who === "me" ? "pl-6" : "pr-6"}>
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">{l.who === "me" ? "You" : name}</p>
            <p className={`mt-0.5 text-sm leading-snug ${l.who === "me" ? "text-slate-300" : "text-white"}`}>{l.text}</p>
          </div>
        ))}
        {live.interviewer !== null && (
          <div className="pr-6" aria-live="off">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">{name}</p>
            <p className="mt-0.5 text-sm leading-snug text-white">
              {live.interviewer}
              <Caret />
            </p>
          </div>
        )}
        {live.interviewer === null && live.me && (
          <div className="pl-6">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">You</p>
            <p className="mt-0.5 text-sm leading-snug text-slate-300">
              {live.me}
              <Caret />
            </p>
          </div>
        )}
        <div ref={end} />
      </div>
    </section>
  );
}
