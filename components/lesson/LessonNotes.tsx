"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FileText, Loader2, RefreshCw, Square } from "lucide-react";
import { Button, Card, useConfirm } from "@/components/ui";
import { NotebookContent } from "@/components/notebook/NotebookContent";
import type { NotesJobView } from "@/lib/lesson/lessonNotesJob";

// The notes of a video: the README under the player, drawn like a Notebook note (diagrams, tables, callouts, questions to reveal).
// The markdown is written by Claude and kept next to the lesson (lib/lesson/lessonNotes.ts); the page renders it on the server and this
// component shows it, and the control to write the notes (or write them again). While Claude is writing, it follows the job and
// the page refreshes when the notes are saved.

const clock = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;

export function LessonNotes({ slug, html, editable }: { slug: string; html: string | null; editable: boolean }) {
  const router = useRouter();
  const ask = useConfirm();
  const [job, setJob] = useState<NotesJobView | null>(null);
  const [available, setAvailable] = useState(false);
  const [error, setError] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const seenRunning = useRef(false); // a job that finished before this page opened is not news

  const poll = useCallback(async () => {
    try {
      const d = await (await fetch(`/api/lessons/${slug}/notes`, { cache: "no-store" })).json();
      setAvailable(!!d.available);
      const j: NotesJobView | null = d.job ?? null;
      if (j?.state === "running") seenRunning.current = true;
      setJob(j);
    } catch {
      /* the notes still show without it */
    }
  }, [slug]);
  useEffect(() => {
    if (editable) void poll();
  }, [editable, poll]);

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
    if (job?.state === "done" && seenRunning.current) {
      seenRunning.current = false;
      router.refresh();
    }
  }, [job, router]);

  async function write() {
    setError("");
    if (html && !(await ask({ title: "Write the notes again?", description: "The notes now under the video are replaced by new ones. If you changed that file by hand, keep a copy first.", confirmLabel: "Write again" }))) return;
    const r = await fetch(`/api/lessons/${slug}/notes`, { method: "POST" }).catch(() => null);
    const d = await r?.json().catch(() => ({}));
    if (!r?.ok) setError(d?.error || "Could not start.");
    else {
      seenRunning.current = true;
      setJob(d.job);
    }
  }
  async function stop() {
    await fetch(`/api/lessons/${slug}/notes`, { method: "DELETE" }).catch(() => null);
    void poll();
  }

  const failed = job && (job.state === "failed" || job.state === "stopped") && job.endedAt && now - job.endedAt < 30 * 60_000 ? job : null;
  const control = !editable ? null : running ? (
    <Button size="sm" variant="secondary" onClick={stop}>
      <Square size={11} aria-hidden /> Stop
    </Button>
  ) : available ? (
    <Button size="sm" variant={html ? "ghost" : "primary"} onClick={write}>
      {html ? <RefreshCw size={13} aria-hidden /> : <FileText size={14} aria-hidden />} {html ? "Write again" : "Write the notes"}
    </Button>
  ) : null;

  if (!html && !editable) return null;

  return (
    <section id="notes" aria-label="Notes" className="mt-10" data-testid="lesson-notes">
      <div className="mb-4 flex items-center justify-between gap-3 border-b border-white/10 pb-3">
        <h2 className="text-lg font-semibold tracking-tight text-white">Notes</h2>
        {control}
      </div>

      {running && (
        <div role="status" className="mb-5 rounded-xl border border-indigo-400/30 bg-indigo-500/[0.07] p-4 text-sm" data-testid="notes-progress">
          <div className="flex items-center gap-2 font-semibold text-white">
            <Loader2 size={15} className="animate-spin text-indigo-300" aria-hidden /> Claude is writing the notes
            <span className="ml-auto text-xs font-normal tabular-nums text-slate-400">{clock(now - job.startedAt)}</span>
          </div>
          <p className="mt-1.5 text-slate-400">{job.steps[job.steps.length - 1]}. This takes a few minutes; you can leave this page.</p>
        </div>
      )}
      {(error || failed) && (
        <p role="alert" className="mb-5 rounded-xl border border-amber-400/30 bg-amber-500/[0.07] px-4 py-3 text-sm text-amber-200">
          {error || (failed?.state === "stopped" ? "Stopped. Nothing was saved." : `The notes could not be written: ${failed?.error}`)}
        </p>
      )}

      {html ? (
        <div className="max-w-[46rem] xl:max-w-[52rem] 2xl:max-w-[58rem] min-[1800px]:max-w-[64rem]">
          <NotebookContent html={html} />
        </div>
      ) : (
        !running && (
          <Card className="p-5 text-sm text-slate-400">
            This video has no notes yet. The notes are a README to revise from without watching the video: a summary with diagrams, tables, pitfalls and questions to test yourself.
          </Card>
        )
      )}
    </section>
  );
}
