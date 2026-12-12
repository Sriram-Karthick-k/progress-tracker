"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, BookOpen, Check, Code2, Copy, Database, Loader2, Minus, Plus, Sparkles, Square, X } from "lucide-react";
import type { JobView } from "@/lib/claudeJob";

export type Track = "dsa" | "mysql";

export const TRACK_LABEL: Record<Track, string> = { dsa: "DSA", mysql: "MySQL" };
const MAX: Record<Track, number> = { dsa: 25, mysql: 12 };
const PER_ITEM_MIN: Record<Track, number> = { dsa: 30, mysql: 15 };

/** The words that start a session in Claude Code (the skill does the rest). */
export function promptFor(track: Track, next: number, count: number) {
  return track === "dsa"
    ? `Create practice ${next}: DSA, a blind set of ${count} problems. Use the practice skill.`
    : `Create practice ${next}: MySQL, ${count} tasks. Use the practice skill.`;
}

const clock = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
const hm = (min: number) => `${Math.floor(min / 60) ? `${Math.floor(min / 60)}h ` : ""}${min % 60 ? `${min % 60}m` : ""}`.trim();

/** What a running job is doing: step labels only, never what Claude says (a DSA set is blind). */
function Progress({ job, now, onStop }: { job: JobView; now: number; onStop: () => void }) {
  const shown = job.steps.slice(-6);
  return (
    <div>
      <div className="flex items-center gap-2 text-sm font-semibold text-white">
        <Loader2 size={15} className="animate-spin text-indigo-300" /> Creating practice {job.number} · {TRACK_LABEL[job.track]} · {job.count} {job.track === "dsa" ? "problems" : "tasks"}
        <span className="ml-auto text-xs font-normal tabular-nums text-slate-400">{clock(now - job.startedAt)}</span>
      </div>
      <ul className="mt-4 space-y-2 text-sm">
        {shown.map((s, i) => (
          <li key={i} className={`flex items-center gap-2.5 ${i === shown.length - 1 ? "text-slate-100" : "text-slate-500"}`}>
            {i === shown.length - 1 ? <Loader2 size={13} className="animate-spin text-indigo-300" /> : <Check size={13} className="text-emerald-400" />} {s}
          </li>
        ))}
      </ul>
      <div className="mt-5 flex items-center justify-between gap-3 text-xs text-slate-500">
        <span>This takes a minute or two. You can close this window; it keeps going.</span>
        <button onClick={onStop} className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-white/10 px-2.5 py-1.5 font-semibold text-slate-300 transition hover:border-rose-400/50 hover:text-rose-300">
          <Square size={11} /> Stop
        </button>
      </div>
    </div>
  );
}

export function NewSessionButton({ next }: { next: number }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [track, setTrack] = useState<Track>("dsa");
  const [count, setCount] = useState(5);
  const [copied, setCopied] = useState(false);
  const [available, setAvailable] = useState(false);
  const [job, setJob] = useState<JobView | null>(null);
  const [hidden, setHidden] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const watched = useRef(new Set<string>()); // jobs seen running in this page: only those are reported when they end
  const refreshed = useRef<string | null>(null);

  const poll = useCallback(async () => {
    try {
      const d = await (await fetch("/api/practice/generate", { cache: "no-store" })).json();
      setAvailable(!!d.available);
      const j: JobView | null = d.job ?? null;
      if (j?.state === "running") watched.current.add(j.id);
      setJob(j);
    } catch {
      /* the page keeps working without it */
    }
  }, []);
  useEffect(() => {
    setMounted(true);
    void poll();
  }, [poll]);
  const running = job?.state === "running";
  useEffect(() => {
    if (!running) return;
    const a = window.setInterval(poll, 1500);
    const b = window.setInterval(() => setNow(Date.now()), 1000);
    return () => {
      window.clearInterval(a);
      window.clearInterval(b);
    };
  }, [running, poll]);
  useEffect(() => {
    if (job?.state === "done" && watched.current.has(job.id) && refreshed.current !== job.id) {
      refreshed.current = job.id;
      router.refresh();
    }
  }, [job, router]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const reported = job && watched.current.has(job.id) && job.id !== hidden ? job : null; // a running job, or one that ended while this page was open
  const finished = reported && reported.state !== "running" ? reported : null;
  const max = MAX[track];
  const minutes = track === "dsa" && count > 10 ? 0 : count * PER_ITEM_MIN[track];
  const prompt = promptFor(track, next, count);

  async function generate() {
    setError("");
    setHidden(null);
    const r = await fetch("/api/practice/generate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ track, count }) }).catch(() => null);
    const d = await r?.json().catch(() => ({}));
    if (!r?.ok) setError(d?.error || "Could not start.");
    else {
      watched.current.add(d.job.id);
      setJob(d.job);
    }
  }
  async function stop() {
    await fetch("/api/practice/generate", { method: "DELETE" }).catch(() => null);
    void poll();
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(prompt);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* clipboard blocked: the text is selectable */
    }
  }

  const tile = (t: Track, Icon: typeof Code2, desc: string, tone: string) => (
    <button
      key={t}
      onClick={() => setTrack(t)}
      className={`flex flex-col items-start gap-2 rounded-xl border p-4 text-left transition ${
        track === t ? "border-indigo-400/60 bg-indigo-500/[0.08] ring-1 ring-indigo-400/30" : "border-white/10 bg-white/[0.02] hover:border-white/25"
      }`}
    >
      <span className={`grid h-9 w-9 place-items-center rounded-lg ${tone}`}>
        <Icon size={18} />
      </span>
      <span className="text-sm font-semibold text-white">{TRACK_LABEL[t]}</span>
      <span className="text-xs leading-relaxed text-slate-400">{desc}</span>
    </button>
  );

  const dialog = (
    <div className="fixed inset-0 z-50 grid place-items-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setOpen(false)} />
      <div role="dialog" aria-modal="true" aria-label="New practice session" className="relative w-full max-w-lg rounded-2xl border border-white/10 bg-slate-900 p-6 shadow-2xl">
        <button onClick={() => setOpen(false)} aria-label="Close" className="absolute right-4 top-4 rounded-md p-1 text-slate-500 transition hover:text-white">
          <X size={16} />
        </button>
        <div className="text-[11px] font-bold uppercase tracking-wider text-indigo-300">Practice {next}</div>
        <h2 className="mt-1 text-xl font-bold tracking-tight text-white">New session</h2>

        {running && reported ? (
          <div className="mt-5">
            <Progress job={reported} now={now} onStop={stop} />
          </div>
        ) : finished ? (
          <div className="mt-5">
            {finished.state === "done" ? (
              <div className="flex flex-wrap items-center gap-3 rounded-xl border border-emerald-500/40 bg-emerald-500/[0.07] p-4 text-sm">
                <Check size={18} className="text-emerald-400" />
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-white">Practice {finished.number} is ready</div>
                  <div className="truncate text-slate-400">{finished.title}</div>
                </div>
                <Link href={`/practice/${finished.number}`} onClick={() => setOpen(false)} className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-500 px-3.5 py-2 text-sm font-semibold text-onaccent transition hover:bg-indigo-400">
                  Open <ArrowRight size={14} />
                </Link>
              </div>
            ) : (
              <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-4 text-sm">
                <X size={18} className={finished.state === "stopped" ? "text-slate-400" : "text-rose-400"} />
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-white">{finished.state === "stopped" ? "Stopped" : "It did not work"}</div>
                  <div className="text-slate-400">{finished.state === "stopped" ? "Nothing was added." : finished.error}</div>
                </div>
              </div>
            )}
            <button onClick={() => setHidden(finished.id)} className="mt-4 text-sm font-medium text-indigo-300 transition hover:text-indigo-200">
              {finished.state === "done" ? "Create another" : "Try again"}
            </button>
          </div>
        ) : (
          <>
            <div className="mt-5 grid grid-cols-2 gap-3">
              {tile("dsa", Code2, "A blind set of LeetCode problems. You solve them on LeetCode.", "bg-indigo-500/15 text-indigo-300")}
              {tile("mysql", Database, "Query tasks with their own tables. You run them here on a real MySQL.", "bg-amber-500/15 text-amber-300")}
            </div>

            <div className="mt-5 flex items-center justify-between gap-4 rounded-xl border border-white/10 bg-white/[0.02] px-4 py-3">
              <div>
                <div className="text-sm font-semibold text-white">{track === "dsa" ? "Problems" : "Tasks"}</div>
                <div className="text-xs text-slate-500">{track === "dsa" && count > 10 ? "untimed" : `${hm(minutes)} time box`}</div>
              </div>
              <div className="flex items-center gap-1">
                <button onClick={() => setCount((c) => Math.max(1, c - 1))} aria-label="Fewer" className="grid h-8 w-8 place-items-center rounded-lg border border-white/10 text-slate-300 transition hover:border-white/25 hover:text-white">
                  <Minus size={14} />
                </button>
                <input
                  type="number"
                  min={1}
                  max={max}
                  value={count}
                  onChange={(e) => setCount(Math.max(1, Math.min(max, Number(e.target.value) || 1)))}
                  aria-label="How many"
                  className="w-12 bg-transparent text-center text-lg font-bold tabular-nums text-white outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
                />
                <button onClick={() => setCount((c) => Math.min(max, c + 1))} aria-label="More" className="grid h-8 w-8 place-items-center rounded-lg border border-white/10 text-slate-300 transition hover:border-white/25 hover:text-white">
                  <Plus size={14} />
                </button>
              </div>
            </div>

            {available ? (
              <button onClick={generate} className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-500 px-4 py-3 text-sm font-semibold text-onaccent transition hover:bg-indigo-400">
                <Sparkles size={15} /> Generate with Claude
              </button>
            ) : (
              <div className="mt-5 rounded-xl border border-amber-500/30 bg-amber-500/[0.06] px-4 py-3 text-sm text-slate-300">
                The <code className="text-slate-200">claude</code> command was not found on this PC, so use the prompt below in Claude Code.
              </div>
            )}
            {error && <div className="mt-3 text-sm text-rose-300">{error}</div>}
          </>
        )}

        <div className="mt-6 border-t border-white/10 pt-4">
          <div className="mb-2 flex items-center justify-between text-xs text-slate-500">
            <span>{available ? "Or paste this into Claude Code" : "Paste this into Claude Code in this project"}</span>
            <Link href="/notebook/practice/overview" onClick={() => setOpen(false)} className="inline-flex items-center gap-1 transition hover:text-white">
              <BookOpen size={12} /> How it works
            </Link>
          </div>
          <div className="flex items-center gap-2">
            <code className="min-w-0 flex-1 rounded-lg border border-white/10 bg-slate-950/70 px-3 py-2 text-xs text-slate-300 [overflow-wrap:anywhere]">{prompt}</code>
            <button onClick={copy} aria-label="Copy the prompt" className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-white/10 text-slate-300 transition hover:border-white/25 hover:text-white">
              {copied ? <Check size={15} className="text-emerald-400" /> : <Copy size={15} />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <div className="flex items-center gap-2">
        {finished?.state === "done" && (
          <Link
            href={`/practice/${finished.number}`}
            onClick={() => setHidden(finished.id)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-sm font-semibold text-emerald-300 transition hover:bg-emerald-500/15"
          >
            <Check size={14} /> Practice {finished.number} is ready
          </Link>
        )}
        <button
          onClick={() => setOpen(true)}
          className="inline-flex items-center gap-2 rounded-xl bg-indigo-500 px-4 py-2.5 text-sm font-semibold text-onaccent shadow-lg shadow-indigo-500/20 transition hover:bg-indigo-400"
        >
          {running && reported ? (
            <>
              <Loader2 size={15} className="animate-spin" /> Creating practice {reported.number} · {clock(now - reported.startedAt)}
            </>
          ) : (
            <>
              <Plus size={16} /> New session
            </>
          )}
        </button>
      </div>
      {mounted && open && createPortal(dialog, document.body)}
    </>
  );
}
