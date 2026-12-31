// Server-only: the "Generate video" job. Claude writes the lesson (lib/lesson/lessonGen.ts), it is saved in a folder, and the
// voice-over is made right away so the video is ready when it is opened. One job at a time; the page polls it.

import fs from "node:fs";
import path from "node:path";
import { claudeAsk } from "../claude/claudeAsk";
import { findClaude } from "../claude/claudeRun";
import { writeLesson } from "./lessonGen";
import { notesJobView, startNotesJob, type NotesJobView } from "./lessonNotesJob";
import { mediaStatus, startBuild, type MediaStatus } from "./lessonMedia";
import { LESSONS_DIR, matchFolder, readTree, saveLesson } from "./lessons";
import { MAX_REQUEST, MIN_REQUEST, folderLabel, parseFolder } from "./lessonPath";
import type { AnyLesson as Lesson } from "./types";

export type VoiceView = { state: "building" | "ready" | "error"; done: number; total: number; error?: string };
export type LessonJobView = {
  id: string;
  request: string;
  state: "running" | "done" | "failed" | "stopped";
  startedAt: number;
  endedAt: number | null;
  steps: string[];
  error: string | null;
  lesson: { slug: string; folder: string; title: string } | null;
  /** Where it went and why, when that is not simply the folder that was open. */
  note: string | null;
  voice: VoiceView | null;
  /** The notes (the README under the video), written after the video is saved. */
  notes: NotesJobView | null;
};

export type JobDeps = {
  ask: (prompt: string, signal: AbortSignal) => Promise<string>;
  build: (slug: string, lesson: Lesson, port: number) => MediaStatus;
  status: (slug: string, lesson: Lesson) => MediaStatus;
  claudeFound: () => boolean;
  authoring: () => string | null;
  /** Starts the notes of a saved video. Left out, no notes are written (the tests that have no Claude). */
  startNotes?: (slug: string) => void;
  root: string;
  pollMs: number;
};

const realDeps: JobDeps = {
  ask: (prompt, signal) => claudeAsk(prompt, { maxMinutes: 15, effort: "medium", signal }),
  build: startBuild,
  status: mediaStatus,
  claudeFound: () => !!findClaude(),
  authoring: () => {
    try {
      return fs.readFileSync(path.join(LESSONS_DIR, "AUTHORING-SLIDES.md"), "utf8");
    } catch {
      return null;
    }
  },
  startNotes: (slug) => void startNotesJob(slug),
  root: LESSONS_DIR,
  pollMs: 1500,
};

type Store = { job: LessonJobView | null; abort: AbortController | null; voiceTimer: NodeJS.Timeout | null };
const g = ((globalThis as unknown as { __lessonJob?: Store }).__lessonJob ??= { job: null, abort: null, voiceTimer: null });

export const lessonJobView = (): LessonJobView | null => (g.job ? { ...g.job, steps: g.job.steps.slice(-8), notes: g.job.lesson ? notesJobView(g.job.lesson.slug) : null } : null);

/** For tests: forget the last job. */
export function clearLessonJob() {
  if (g.voiceTimer) clearInterval(g.voiceTimer);
  g.job = null;
  g.abort = null;
  g.voiceTimer = null;
}

const push = (j: LessonJobView, label: string) => {
  if (j.steps[j.steps.length - 1] !== label) j.steps.push(label);
  if (j.steps.length > 60) j.steps.splice(0, j.steps.length - 60);
};

/** Follows the voice-over being made, until it is ready, fails, or half an hour has passed. */
function watchVoice(j: LessonJobView, slug: string, lesson: Lesson, deps: JobDeps) {
  const started = Date.now();
  const tick = () => {
    const s = deps.status(slug, lesson);
    if (s.state === "ready") j.voice = { state: "ready", done: s.total, total: s.total };
    else if (s.state === "error") j.voice = { state: "error", done: s.done, total: s.total, error: s.error };
    else j.voice = { state: "building", done: s.done, total: s.total };
    const over = j.voice.state !== "building" || Date.now() - started > 30 * 60_000;
    if (over && g.voiceTimer) {
      clearInterval(g.voiceTimer);
      g.voiceTimer = null;
    }
  };
  if (g.voiceTimer) clearInterval(g.voiceTimer);
  g.voiceTimer = setInterval(tick, deps.pollMs);
  g.voiceTimer.unref?.();
  tick();
}

async function run(j: LessonJobView, request: string, current: string, port: number, ctl: AbortController, deps: JobDeps) {
  const fail = (error: string) => {
    if (j.state === "stopped") return;
    j.state = "failed";
    j.error = error;
    j.endedAt = Date.now();
  };
  try {
    const authoring = deps.authoring();
    if (!authoring) return fail("content/lessons/AUTHORING-SLIDES.md is missing, so there are no rules to give Claude.");
    const tree = readTree(deps.root);
    const result = await writeLesson({
      input: { request, folders: tree.folders, current, authoring },
      ask: (prompt) => deps.ask(prompt, ctl.signal),
      onStep: (label) => j.state === "running" && push(j, label),
      signal: ctl.signal,
    });
    if (j.state === "stopped") return;
    if (!result.ok) return fail(result.error);

    // the folder: the one the request named, when it exists; otherwise the one that was open
    const latest = readTree(deps.root);
    const named = result.folder ? matchFolder(latest, result.folder) : null;
    const open = current ? matchFolder(latest, current) : "";
    if (result.folder && !named) j.note = `There is no folder called "${result.folder}", so the video went into ${open === "" ? "the top level" : open ? folderLabel(open) : "the top level"}.`;
    else if (named) j.note = `Your request named ${folderLabel(named)}, so the video went there.`;
    const target = named ?? open;
    if (target === null) return fail("The folder you had open no longer exists.");

    const saved = saveLesson(target, result.lesson, deps.root);
    j.lesson = { slug: saved.slug, folder: saved.folder, title: saved.lesson.title };
    push(j, `Saved in ${saved.folder || "the top level"}`);
    j.state = "done";
    j.endedAt = Date.now();

    // the notes, the README under the video, are written in the background while the voice-over is made
    try {
      deps.startNotes?.(saved.slug);
    } catch {
      /* the page has a button for the notes: a video is never lost over them */
    }

    // the voice-over, so the first play does not wait for it
    push(j, "Making the voice-over");
    try {
      deps.build(saved.slug, saved.lesson, port);
      watchVoice(j, saved.slug, saved.lesson, deps);
    } catch (e) {
      j.voice = { state: "error", done: 0, total: saved.lesson.steps.length, error: (e as Error).message };
    }
  } catch (e) {
    fail((e as Error).message || "The video could not be made.");
  }
}

export function startLessonJob(
  input: { request: string; folder: string; appPort: number },
  deps: JobDeps = realDeps,
): { ok: true; job: LessonJobView } | { ok: false; error: string } {
  if (g.job?.state === "running") return { ok: false, error: "A video is already being made." };
  const request = input.request.trim();
  if (request.length < MIN_REQUEST) return { ok: false, error: "Say what the video should teach." };
  if (request.length > MAX_REQUEST) return { ok: false, error: `Keep the request under ${MAX_REQUEST} characters.` };
  const names = parseFolder(input.folder);
  const tree = readTree(deps.root);
  const folder = names === null ? null : names.length === 0 ? "" : matchFolder(tree, input.folder);
  if (folder === null) return { ok: false, error: "That folder does not exist." };
  if (!deps.claudeFound()) return { ok: false, error: "The claude command was not found on this PC." };

  const job: LessonJobView = { id: `${Date.now()}`, request, state: "running", startedAt: Date.now(), endedAt: null, steps: ["Starting Claude"], error: null, lesson: null, note: null, voice: null, notes: null };
  const ctl = new AbortController();
  if (g.voiceTimer) clearInterval(g.voiceTimer);
  g.voiceTimer = null;
  g.job = job;
  g.abort = ctl;
  void run(job, request, folder, input.appPort, ctl, deps);
  return { ok: true, job: lessonJobView()! };
}

export function stopLessonJob(): boolean {
  const j = g.job;
  if (!j || j.state !== "running" || !g.abort) return false;
  j.state = "stopped";
  j.error = "Stopped.";
  j.endedAt = Date.now();
  g.abort.abort();
  return true;
}
