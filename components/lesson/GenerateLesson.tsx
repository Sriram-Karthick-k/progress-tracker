"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Check, FileText, Loader2, Mic, Sparkles, Square, X } from "lucide-react";
import type { LessonJobView } from "@/lib/lesson/lessonJob";
import { MAX_REQUEST, MIN_REQUEST } from "@/lib/lesson/lessonPath";
import { Select, Button, ButtonLink } from "@/components/ui";

// The "Make a video" button of the Lessons page and its window: describe a topic, Claude writes the lesson, it is saved in
// the folder that is open (or the one the request names), and the voice-over is made. The job runs on the server, so the
// window can be closed and the page left while it works.

const clock = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

const FIELD = "w-full rounded-lg border border-white/10 bg-slate-950/70 px-3 py-2 text-sm text-white outline-none placeholder:text-slate-600 focus:border-indigo-400/60";

function Progress({ job, now, onStop }: { job: LessonJobView; now: number; onStop: () => void }) {
  const shown = job.steps.slice(-6);
  return (
    <div data-testid="gen-running">
      <div className="flex items-center gap-2 text-sm font-semibold text-white">
        <Loader2 size={15} className="animate-spin text-indigo-300" aria-hidden /> Making your video
        <span className="ml-auto text-xs font-normal tabular-nums text-slate-400">{clock(now - job.startedAt)}</span>
      </div>
      <p className="mt-2 line-clamp-2 text-sm text-slate-400">{job.request}</p>
      <ul className="mt-4 space-y-2 text-sm">
        {shown.map((s, i) => (
          <li key={i} className={`flex items-center gap-2.5 ${i === shown.length - 1 ? "text-slate-100" : "text-slate-500"}`}>
            {i === shown.length - 1 ? <Loader2 size={13} className="animate-spin text-indigo-300" aria-hidden /> : <Check size={13} className="text-emerald-400" aria-hidden />} {s}
          </li>
        ))}
      </ul>
      <div className="mt-5 flex items-center justify-between gap-3 text-xs text-slate-500">
        <span>This takes a few minutes. You can close this window; it keeps going.</span>
        <Button size="sm" onClick={onStop} className="shrink-0">
          <Square size={11} aria-hidden /> Stop
        </Button>
      </div>
    </div>
  );
}

function Notes({ job }: { job: LessonJobView }) {
  const n = job.notes;
  if (!n) return null;
  if (n.state === "running") return <p className="mt-2 flex items-center gap-2 text-xs text-slate-400" data-testid="gen-notes"><FileText size={13} aria-hidden /> Writing the notes (the README under the video): {n.steps[n.steps.length - 1]}</p>;
  if (n.state === "done") return <p className="mt-2 flex items-center gap-2 text-xs text-slate-400"><FileText size={13} aria-hidden /> Notes ready under the video{n.diagrams ? `, with ${n.diagrams} diagram${n.diagrams === 1 ? "" : "s"}` : ""}.</p>;
  return <p className="mt-2 flex items-start gap-2 text-xs text-amber-200"><FileText size={13} className="mt-0.5 shrink-0" aria-hidden /> The notes could not be written now. Open the video and press Write the notes.</p>;
}

function Voice({ job }: { job: LessonJobView }) {
  const v = job.voice;
  if (!v) return null;
  if (v.state === "error") return <p className="mt-3 flex items-start gap-2 text-xs text-amber-200"><Mic size={13} className="mt-0.5 shrink-0" aria-hidden /> The voice-over could not be made now. It is made when you first open the video.</p>;
  const pct = v.total > 0 ? Math.round((v.done / v.total) * 100) : 0;
  if (v.state === "ready") return <p className="mt-3 flex items-center gap-2 text-xs text-slate-400"><Mic size={13} aria-hidden /> Voice-over ready, saved on this PC.</p>;
  return (
    <div className="mt-3" data-testid="gen-voice">
      <div className="flex items-center gap-2 text-xs text-slate-400">
        <Mic size={13} aria-hidden /> Making the voice-over: {v.done} of {v.total} lines
      </div>
      <div role="progressbar" aria-label="Voice-over progress" aria-valuemin={0} aria-valuemax={v.total} aria-valuenow={v.done} className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/10">
        <div className="h-full rounded-full bg-indigo-400 transition-[width] duration-500" style={{ width: `${Math.max(4, pct)}%` }} />
      </div>
    </div>
  );
}

export function GenerateLesson({ folder, folders, openOnLoad = false }: { folder: string; folders: string[]; openOnLoad?: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(openOnLoad);
  const [mounted, setMounted] = useState(false);
  const [request, setRequest] = useState("");
  const [where, setWhere] = useState(folder);
  const [available, setAvailable] = useState(true);
  const [job, setJob] = useState<LessonJobView | null>(null);
  const [hidden, setHidden] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const watched = useRef(new Set<string>()); // jobs seen running in this page: only those are reported when they end
  const refreshed = useRef<string | null>(null);

  const poll = useCallback(async () => {
    try {
      const d = await (await fetch("/api/lessons/generate", { cache: "no-store" })).json();
      setAvailable(!!d.available);
      const j: LessonJobView | null = d.job ?? null;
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
  useEffect(() => setWhere(folder), [folder]);

  const running = job?.state === "running";
  const voiceBuilding = job?.voice?.state === "building" && watched.current.has(job.id);
  const notesWriting = job?.notes?.state === "running" && watched.current.has(job.id);
  useEffect(() => {
    if (!running && !voiceBuilding && !notesWriting) return;
    const a = window.setInterval(poll, 1500);
    const b = window.setInterval(() => setNow(Date.now()), 1000);
    return () => {
      window.clearInterval(a);
      window.clearInterval(b);
    };
  }, [running, voiceBuilding, notesWriting, poll]);
  // when a video this page watched is saved, the list under the button gets it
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

  const reported = job && watched.current.has(job.id) && job.id !== hidden ? job : null;
  const finished = reported && reported.state !== "running" ? reported : null;
  const tooShort = request.trim().length < MIN_REQUEST;

  async function start() {
    setError("");
    setHidden(null);
    const r = await fetch("/api/lessons/generate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ request: request.trim(), folder: where }) }).catch(() => null);
    const d = await r?.json().catch(() => ({}));
    if (!r?.ok) setError(d?.error || "Could not start.");
    else {
      watched.current.add(d.job.id);
      setJob(d.job);
    }
  }
  async function stop() {
    await fetch("/api/lessons/generate", { method: "DELETE" }).catch(() => null);
    void poll();
  }

  const dialog = (
    <div className="fixed inset-0 z-50 grid place-items-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setOpen(false)} />
      <div role="dialog" aria-modal="true" aria-label="Make a video" className="relative max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-white/10 bg-slate-900 p-6 shadow-2xl">
        <Button variant="link" onClick={() => setOpen(false)} aria-label="Close" className="absolute right-4 top-4">
          <X size={16} aria-hidden />
        </Button>
        <div className="text-2xs font-bold uppercase tracking-wider text-indigo-400">Lessons</div>
        <h2 className="mt-1 text-xl font-bold tracking-tight text-white">Make a video with Claude</h2>
        <p className="mt-1 text-sm text-slate-400">Claude writes the lesson, draws it, and the voice-over is recorded on this PC.</p>

        {running && reported ? (
          <div className="mt-5">
            <Progress job={reported} now={now} onStop={stop} />
          </div>
        ) : finished ? (
          <div className="mt-5" data-testid="gen-finished">
            {finished.state === "done" && finished.lesson ? (
              <>
                <div className="flex items-center gap-3 rounded-xl border border-emerald-500/40 bg-emerald-500/[0.07] p-4 text-sm">
                  <Check size={18} className="shrink-0 text-emerald-400" aria-hidden />
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-white">{finished.lesson.title}</div>
                    <div className="text-slate-400">Saved in {finished.lesson.folder || "the top level"}</div>
                  </div>
                  <ButtonLink variant="primary" href={`/lessons/${finished.lesson.slug}`} onClick={() => setOpen(false)} className="shrink-0">
                    Open <ArrowRight size={14} aria-hidden />
                  </ButtonLink>
                </div>
                {finished.note && <p className="mt-3 text-xs text-slate-400">{finished.note}</p>}
                <Voice job={finished} />
                <Notes job={finished} />
              </>
            ) : (
              <div className="flex items-start gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-4 text-sm">
                <X size={18} className={`mt-0.5 shrink-0 ${finished.state === "stopped" ? "text-slate-400" : "text-rose-400"}`} aria-hidden />
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-white">{finished.state === "stopped" ? "Stopped" : "It did not work"}</div>
                  <div className="text-slate-400">{finished.state === "stopped" ? "Nothing was saved." : finished.error}</div>
                </div>
              </div>
            )}
            <Button variant="link" onClick={() => setHidden(finished.id)} className="mt-4">
              {finished.state === "done" ? "Make another video" : "Change the request"}
            </Button>
          </div>
        ) : (
          <>
            <div className="mt-5">
              <div className="flex items-center justify-between">
                <label htmlFor="gen-request" className="text-sm font-semibold text-white">
                  What should the video teach?
                </label>
                <span className="text-2xs tabular-nums text-slate-600">
                  {request.length}/{MAX_REQUEST}
                </span>
              </div>
              <textarea
                id="gen-request"
                autoFocus
                value={request}
                maxLength={MAX_REQUEST}
                onChange={(e) => setRequest(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && available && !tooShort) void start();
                }}
                rows={4}
                placeholder="e.g. Design a rate limiter: token bucket against sliding window"
                className={`${FIELD} mt-2 resize-none`}
              />
            </div>

            <div className="mt-3 rounded-xl border border-white/10 bg-white/[0.02] px-4 py-3">
              <label htmlFor="gen-folder" className="text-sm font-semibold text-white">
                Save in
              </label>
              <Select id="gen-folder" label="Save in" className="mt-2" value={where} onValueChange={setWhere} options={[{ value: "", label: "Video lessons (top level)" }, ...folders.map((f) => ({ value: f, label: f }))]} />
              <p className="mt-2 text-xs text-slate-500">Or name a folder in the request, like “in LLD”, and it goes there instead.</p>
            </div>

            {available ? (
              <Button variant="primary" size="lg" onClick={start} disabled={tooShort} className="mt-5 w-full">
                <Sparkles size={15} aria-hidden /> Make the video
              </Button>
            ) : (
              <div className="mt-5 rounded-xl border border-amber-500/30 bg-amber-500/[0.06] px-4 py-3 text-sm text-slate-300">
                A video can only be made from the PC that runs the app, with the <code className="text-slate-200">claude</code> command installed.
              </div>
            )}
            {error && <div className="mt-3 text-sm text-rose-500">{error}</div>}
          </>
        )}
      </div>
    </div>
  );

  return (
    <>
      <Button variant="primary" onClick={() => setOpen(true)}>
        {running && reported ? (
          <>
            <Loader2 size={15} className="animate-spin" aria-hidden /> Making · {clock(now - reported.startedAt)}
          </>
        ) : (
          <>
            <Sparkles size={15} aria-hidden /> Generate video
          </>
        )}
      </Button>
      {mounted && open && createPortal(dialog, document.body)}
    </>
  );
}
