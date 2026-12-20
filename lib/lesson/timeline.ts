// The lesson as a video timeline: how many frames each step lasts and when each word is said. Pure: the Remotion player
// (components/lesson/video) draws any frame from this, and the same timeline would render an MP4.
//
// A step is: its picture arrives, a moment later the voice starts (LEAD), the line is spoken, a breath of silence (TAIL), the
// next step. The step lasts as long as that takes, so nobody sets a duration by hand. Without a voice clip the line is
// given the time it takes to read.

import { estimateWords, type WordTime } from "./align";

export const FPS = 30;
export const WIDTH = 1280;
export const HEIGHT = 720;
export const SECONDS = { intro: 2.4, lead: 0.45, tail: 0.65, minStep: 2.4, outro: 2.2, readPerWord: 0.38 } as const;

export type StepMedia = { durationSec: number; words: WordTime[]; url: string };
export type SpanWord = { text: string; from: number; to: number }; // absolute frames
export type StepSpan = {
  index: number;
  /** First frame of the step and how many frames it lasts. */
  from: number;
  dur: number;
  /** Where the voice clip starts and how long it is, in frames (0 without a clip). */
  audioFrom: number;
  audioFrames: number;
  url: string | null;
  words: SpanWord[];
};
export type Timeline = {
  fps: number;
  introFrames: number;
  outroFrames: number;
  steps: StepSpan[];
  total: number;
  /** The one audio file of the whole video (lib/lesson/master.ts), from frame 0; null: each step plays its own clip. */
  master: string | null;
};

const frames = (sec: number) => Math.round(sec * FPS);

export function compileTimeline(steps: { say: string }[], media: (StepMedia | null)[], master: string | null = null): Timeline {
  const introFrames = frames(SECONDS.intro);
  let at = introFrames;
  const spans: StepSpan[] = steps.map((step, index) => {
    const m = media[index] ?? null;
    const wordCount = step.say.trim().split(/\s+/).length;
    const speech = m ? m.durationSec : Math.max(1.2, wordCount * SECONDS.readPerWord);
    const dur = Math.max(frames(SECONDS.minStep), frames(SECONDS.lead + speech + SECONDS.tail));
    const audioFrom = at + frames(SECONDS.lead);
    const words = (m ? m.words : estimateWords(step.say, speech)).map((w) => ({ text: w.text, from: audioFrom + frames(w.t0), to: audioFrom + frames(w.t1) }));
    const span: StepSpan = { index, from: at, dur, audioFrom, audioFrames: m ? frames(m.durationSec) : 0, url: m ? m.url : null, words };
    at += dur;
    return span;
  });
  const outroFrames = frames(SECONDS.outro);
  return { fps: FPS, introFrames, outroFrames, steps: spans, total: at + outroFrames, master };
}

export type Where = { kind: "intro"; local: number } | { kind: "step"; index: number; local: number } | { kind: "outro"; local: number };

/** What the frame belongs to: the title card, a step (and how far into it), or the closing card. */
export function locate(tl: Timeline, frame: number): Where {
  if (frame < tl.introFrames) return { kind: "intro", local: frame };
  const last = tl.steps[tl.steps.length - 1];
  const end = last.from + last.dur;
  if (frame >= end) return { kind: "outro", local: frame - end };
  let lo = 0;
  let hi = tl.steps.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (tl.steps[mid].from <= frame) lo = mid;
    else hi = mid - 1;
  }
  return { kind: "step", index: lo, local: frame - tl.steps[lo].from };
}

/** The step a frame is in (the first step during the title card, the last one during the closing card). */
export const stepAt = (tl: Timeline, frame: number): number => {
  const w = locate(tl, frame);
  return w.kind === "step" ? w.index : w.kind === "intro" ? 0 : tl.steps.length - 1;
};
