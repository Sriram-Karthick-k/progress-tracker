"use client";

// An LLD or HLD practice session. Each task is a design question you answer in the app: an LLD task with notes and a
// class sketch (the same pad as the LLD round of an interview), an HLD task with a whiteboard and notes (the same
// board as the HLD round). Nothing here can be marked by a program, so you say when a task is Solved, as in DSA, and
// "Ask Claude" reviews your approach whenever you want. Your work is kept in data/practice/answers-<n>.json.

import { useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { Check, Flag, RotateCcw, SkipForward, Trophy, X } from "lucide-react";
import { Card, PAGE } from "@/components/ui";
import { DesignWorkspace } from "@/components/interview/workspaces/DesignWorkspace";
import { isLongBox, type DesignSession as DesignSessionData, type DesignTask, type PracticeStatus } from "@/lib/practice/practiceParse";
import type { Review } from "@/lib/practice/practiceAnswers";
import { DeadlinePanel } from "./DeadlinePanel";
import { PracticeTimer } from "./PracticeTimer";
import { ReviewPanel } from "./ReviewPanel";
import { SessionHeader } from "./SessionHeader";
import { LEVEL_COLOR, STATUS_STYLE, effectiveStatus, isFinished, summarize } from "./shared";
import { useWorkSave } from "./useWorkSave";

// the whiteboard is a big library: it is only fetched when an HLD session opens
const Board = dynamic(() => import("@/components/interview/workspaces/WhiteboardWorkspace").then((m) => m.WhiteboardWorkspace), {
  ssr: false,
  loading: () => <div className="grid h-full place-items-center text-sm text-slate-500">Opening the whiteboard…</div>,
});

type Work = Record<string, { text: string; scene: string }>;

/** True once there is anything to check: some text, or at least one shape on the whiteboard. */
const written = (w: { text: string; scene: string } | undefined) => !!w && (w.text.trim() !== "" || /"type"\s*:/.test(w.scene));

export function DesignSession({ session, statements, work, reviews, prev, next }: { session: DesignSessionData; statements: Record<string, string>; work: Work; reviews: Record<string, Review[]>; prev: number | null; next: number | null }) {
  const router = useRouter();
  const hld = session.kind === "hld";
  const [cur, setCur] = useState(() => (session.items.find((t) => t.status === "Not started" || t.status === "In progress") ?? session.items[0]).q);
  const task: DesignTask = session.items.find((t) => t.q === cur) ?? session.items[0];
  const status = effectiveStatus(task, undefined);
  const sum = summarize(session, () => undefined);
  const pct = sum.totalPoints ? Math.round((sum.points / sum.totalPoints) * 100) : 0;

  const save = useWorkSave(session.n);
  const live = useRef<Work>({ ...work }); // the newest work of each task, saved or not
  const [filled, setFilled] = useState<Record<string, boolean>>(() => Object.fromEntries(Object.entries(work).map(([q, w]) => [q, written(w)])));
  const [reviewsBy, setReviewsBy] = useState<Record<string, Review[]>>(reviews);
  const [error, setError] = useState("");

  const edit = (q: string, text: string, scene?: string) => {
    const was = live.current[q] ?? { text: "", scene: "" };
    // the whiteboard reports an empty board when it opens: that is not something you drew, so it is neither kept nor a reason to save
    if (scene !== undefined && !was.scene && !/"type"\s*:/.test(scene)) {
      if (text === was.text) return;
      scene = undefined;
    }
    const w = { text, scene: scene ?? was.scene };
    live.current[q] = w;
    setFilled((f) => (f[q] === written(w) ? f : { ...f, [q]: written(w) }));
    save.set(q, text, scene);
  };

  async function mark(s?: PracticeStatus, start?: boolean) {
    setError("");
    const r = await fetch("/api/practice", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ session: session.n, q: cur, status: s, start }) }).catch(() => null);
    if (!r?.ok) setError((await r?.json().catch(() => ({})))?.error || "Could not save.");
    else router.refresh();
  }

  // what you can do next, as one segmented control, the same as a DSA problem: only the choices that make sense now
  const choices: { key: string; label: string; icon: React.ReactNode; tone: string; run: () => void }[] = [];
  if (status === "Not started") choices.push({ key: "start", label: "Start", icon: <Flag size={13} />, tone: "text-indigo-400 hover:bg-indigo-500/10", run: () => mark(undefined, true) });
  if (status !== "Solved") choices.push({ key: "solved", label: "Solved", icon: <Check size={13} />, tone: "text-emerald-400 hover:bg-emerald-500/10", run: () => mark("Solved") });
  if (status !== "Failed" && (status === "In progress" || isFinished(status))) choices.push({ key: "failed", label: "Failed", icon: <X size={13} />, tone: "text-rose-400 hover:bg-rose-500/10", run: () => mark("Failed") });
  if (status !== "Skipped") choices.push({ key: "skip", label: "Skip", icon: <SkipForward size={13} />, tone: "text-slate-400 hover:bg-white/[0.06] hover:text-white", run: () => mark("Skipped") });

  const start = live.current[cur] ?? { text: "", scene: "" };
  const shownError = error || save.error;

  return (
    <div className={PAGE}>
      <SessionHeader session={session} kindLabel={hld ? "HLD" : "LLD"} accent={hld ? "text-sky-400" : "text-emerald-400"} prev={prev} next={next} />
      {shownError && <div className="mb-4 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-sm text-rose-200">{shownError}</div>}

      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 xl:grid-cols-[15rem_minmax(0,1fr)]">
        {/* ---- tasks, timer, score ---- */}
        <aside className="space-y-4 xl:sticky xl:top-[calc(1.5rem+var(--nav-top,0px))] xl:self-start">
          <Card className="p-2">
            {session.items.map((t) => {
              const st = effectiveStatus(t, undefined);
              return (
                <button
                  key={t.q}
                  onClick={() => {
                    void save.flush(); // leaving a task saves it
                    setCur(t.q);
                  }}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition ${cur === t.q ? "bg-white/[0.07] text-white" : "text-slate-400 hover:bg-white/[0.04] hover:text-white"}`}
                >
                  <span className="w-6 text-xs font-bold" style={{ color: LEVEL_COLOR[t.level] }}>{t.q}</span>
                  <span className="min-w-0 flex-1 truncate">{t.title}</span>
                  <span title={st} className={`h-2 w-2 shrink-0 rounded-full ${STATUS_STYLE[st].dot}`} />
                </button>
              );
            })}
          </Card>
          {isLongBox(session.timeBoxMinutes) ? (
            <DeadlinePanel day={session.day} minutes={session.timeBoxMinutes} solved={sum.solved} total={sum.total} finished={sum.finished} completed={!!session.completedOn} />
          ) : (
            <PracticeTimer n={session.n} minutes={session.timeBoxMinutes} />
          )}
          <Card className="p-4">
            <div className="flex items-center gap-2 text-2xs font-bold uppercase tracking-wider text-slate-500">
              <Trophy size={14} /> Score
            </div>
            <div className="mt-1.5 flex items-baseline gap-2">
              <span className="text-3xl font-bold tabular-nums text-white">{sum.points}</span>
              <span className="text-sm text-slate-500">/ {sum.totalPoints} points</span>
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
              <div className="h-full rounded-full bg-gradient-to-r from-indigo-400 to-emerald-400 transition-[width]" style={{ width: `${pct}%` }} />
            </div>
            <div className="mt-2 text-xs text-slate-400">{sum.solved} of {sum.total} solved</div>
          </Card>
        </aside>

        {/* ---- the question, your design, and Claude ---- */}
        <section className="min-w-0 space-y-4">
          <Card className="p-5">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-bold" style={{ color: LEVEL_COLOR[task.level] }}>{task.level}</span>
              <span className="rounded-md border border-white/10 bg-white/[0.04] px-2 py-0.5 font-semibold tabular-nums text-slate-300">{task.points} pts</span>
              <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-semibold ${STATUS_STYLE[status].pill}`}>
                <span className={`h-1.5 w-1.5 rounded-full ${STATUS_STYLE[status].dot}`} /> {status}
              </span>
            </div>
            <h2 className="mt-2 text-lg font-semibold text-white">{task.q}. {task.title}</h2>
            <div className="md-body mt-3" dangerouslySetInnerHTML={{ __html: statements[task.q] ?? "" }} />
            <div className="mt-4 flex items-center gap-1.5 border-t border-white/10 pt-4">
              <div className="grid flex-1 grid-flow-col auto-cols-fr divide-x divide-white/10 overflow-hidden rounded-lg border border-white/10 sm:flex-none">
                {choices.map((c) => (
                  <button key={c.key} onClick={c.run} className={`inline-flex h-9 items-center justify-center gap-1.5 px-3.5 text-xs font-semibold transition sm:text-sm ${c.tone}`}>
                    {c.icon} {c.label}
                  </button>
                ))}
              </div>
              {status !== "Not started" && (
                <button onClick={() => mark("Not started")} title="Back to Not started" aria-label="Back to Not started" className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-white/10 text-slate-500 transition hover:border-white/25 hover:text-white">
                  <RotateCcw size={14} />
                </button>
              )}
            </div>
          </Card>

          <Card className="overflow-hidden">
            <div className={`${hld ? "h-[34rem] sm:h-[44rem]" : "h-[32rem] sm:h-[38rem]"} min-h-0`}>
              {hld ? (
                <Board key={cur} initial={{ content: start.scene, text: start.text }} problem="" readOnly={false} hideQuestion onChange={(scene, notes) => edit(cur, notes, scene)} />
              ) : (
                <DesignWorkspace key={cur} initial={start.text} problem="" readOnly={false} hideQuestion onChange={(text) => edit(cur, text)} />
              )}
            </div>
          </Card>

          <ReviewPanel
            key={cur}
            session={session.n}
            q={cur}
            reviews={reviewsBy[cur] ?? []}
            onReviews={(q, rs) => setReviewsBy((m) => ({ ...m, [q]: rs }))}
            flush={save.flush}
            empty={!filled[cur]}
            emptyHint={hld ? "Add notes or draw on the board first: there is nothing to check yet." : "Write your design first: there is nothing to check yet."}
            placeholder={hld ? "Optional question, e.g. “Where is my design going to break at 10x the traffic?”" : "Optional question, e.g. “Is a separate class for each vehicle type over-engineering?”"}
          />
        </section>
      </div>
    </div>
  );
}
