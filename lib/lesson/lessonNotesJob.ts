// Server-only: the "Write the notes" job. Claude writes the README of one lesson (lib/lesson/lessonNotesGen.ts) and it is saved next to the
// lesson (lib/lesson/lessonNotes.ts). It runs on its own after a video is made, and again whenever the lesson page asks for it (a lesson made
// before notes existed, or notes that should be written again). One at a time, because each is a whole answer from Claude.

import fs from "node:fs";
import path from "node:path";
import { claudeAsk } from "../claude/claudeAsk";
import { findClaude } from "../claude/claudeRun";
import { checkWithMermaid, makeNotes } from "./lessonNotesGen";
import { saveNotes } from "./lessonNotes";
import { LESSONS_DIR, getLesson } from "./lessons";

export type NotesJobView = {
  slug: string;
  state: "running" | "done" | "failed" | "stopped";
  startedAt: number;
  endedAt: number | null;
  steps: string[];
  error: string | null;
  /** When it is done: how many diagrams the notes have and how many had to be left out. */
  diagrams: number | null;
  dropped: number | null;
};

export type NotesJobDeps = {
  ask: (prompt: string, signal: AbortSignal) => Promise<string>;
  check: (sources: string[]) => Promise<(string | null)[]>;
  claudeFound: () => boolean;
  guide: () => string | null;
  root: string;
};

const realDeps: NotesJobDeps = {
  ask: (prompt, signal) => claudeAsk(prompt, { maxMinutes: 12, effort: "medium", signal }),
  check: checkWithMermaid,
  claudeFound: () => !!findClaude(),
  guide: () => {
    try {
      return fs.readFileSync(path.join(LESSONS_DIR, "AUTHORING-NOTES.md"), "utf8");
    } catch {
      return null;
    }
  },
  root: LESSONS_DIR,
};

type Entry = { view: NotesJobView; abort: AbortController };
const g = ((globalThis as unknown as { __lessonNotesJob?: { jobs: Map<string, Entry> } }).__lessonNotesJob ??= { jobs: new Map() });

export const notesJobView = (slug: string): NotesJobView | null => {
  const e = g.jobs.get(slug);
  return e ? { ...e.view, steps: e.view.steps.slice(-6) } : null;
};

/** For tests: forget every job. */
export const clearNotesJobs = () => g.jobs.clear();

const running = () => [...g.jobs.values()].find((e) => e.view.state === "running");

async function run(e: Entry, deps: NotesJobDeps) {
  const j = e.view;
  const end = (state: NotesJobView["state"], error: string | null = null) => {
    if (j.state !== "running") return; // stopped already
    j.state = state;
    j.error = error;
    j.endedAt = Date.now();
  };
  const push = (label: string) => {
    if (j.state === "running" && j.steps[j.steps.length - 1] !== label) j.steps.push(label);
  };
  try {
    const guide = deps.guide();
    if (!guide) return end("failed", "content/lessons/AUTHORING-NOTES.md is missing, so there are no rules to give Claude.");
    const entry = getLesson(j.slug, deps.root);
    if (!entry?.lesson) return end("failed", "There is no such video.");
    const result = await makeNotes({ lesson: entry.lesson, guide, ask: (p) => deps.ask(p, e.abort.signal), check: deps.check, onStep: push });
    if (j.state !== "running") return;
    if (!result.ok) return end("failed", result.error);
    const saved = saveNotes(j.slug, result.markdown, deps.root);
    if (!saved.ok) return end("failed", saved.error);
    j.diagrams = result.diagrams;
    j.dropped = result.dropped;
    push("Notes saved");
    end("done");
  } catch (err) {
    end("failed", (err as Error).message || "The notes could not be written.");
  }
}

export function startNotesJob(slug: string, deps: NotesJobDeps = realDeps): { ok: true; job: NotesJobView } | { ok: false; error: string } {
  if (running()) return { ok: false, error: "Notes are already being written for a video." };
  const entry = getLesson(slug, deps.root);
  if (!entry?.lesson) return { ok: false, error: "There is no such video." };
  if (!deps.claudeFound()) return { ok: false, error: "The claude command was not found on this PC." };
  const view: NotesJobView = { slug, state: "running", startedAt: Date.now(), endedAt: null, steps: ["Starting Claude"], error: null, diagrams: null, dropped: null };
  const e: Entry = { view, abort: new AbortController() };
  g.jobs.set(slug, e);
  void run(e, deps);
  return { ok: true, job: notesJobView(slug)! };
}

export function stopNotesJob(slug: string): boolean {
  const e = g.jobs.get(slug);
  if (!e || e.view.state !== "running") return false;
  e.view.state = "stopped";
  e.view.error = "Stopped.";
  e.view.endedAt = Date.now();
  e.abort.abort();
  return true;
}
