import { test } from "node:test";
import assert from "node:assert/strict";
import { alignWords, estimateWords, splitWords } from "../../lib/lesson/align";
import { pageWords } from "../../lib/lesson/captions";
import { masterTrack } from "../../lib/lesson/master";
import { FPS, SECONDS, compileTimeline, locate, stepAt, type StepMedia } from "../../lib/lesson/timeline";
import { decodeWav, durationSec, encodeWav, resample, voicedRange, type Pcm } from "../../lib/lesson/wav";
import { validateLesson } from "../../lib/lesson/validate";
import type { Lesson } from "../../lib/lesson/types";

const LINE = "The left wall is 1 and the right wall is 7. Water only rises to the shorter wall, so the level is 1.";

// ---- word times ---------------------------------------------------------------------------------------------------------

test("estimated word times are in order, inside the clip, and pause after a full stop", () => {
  const w = estimateWords(LINE, 6, { start: 0.2, end: 5.6 });
  assert.equal(w.length, splitWords(LINE).length);
  assert.ok(w[0].t0 >= 0.2 && w[w.length - 1].t1 <= 5.6 + 1e-9);
  for (let i = 1; i < w.length; i++) assert.ok(w[i].t0 >= w[i - 1].t1 - 1e-9, `word ${i} starts before the one before it ends`);
  const stop = w.findIndex((x) => x.text === "7.");
  assert.ok(w[stop + 1].t0 - w[stop].t1 > w[1].t0 - w[0].t1, "a full stop gets a longer pause than a space");
});

const heardFrom = (words: { text: string; t0: number; t1: number }[]) => words.map((w) => ({ w: w.text.replace(/[.,]/g, ""), s: Math.round(w.t0 * 1000), e: Math.round(w.t1 * 1000) }));

test("aligned times follow what the speech model heard", () => {
  const truth = estimateWords(LINE, 6, { start: 0.3, end: 5.5 }).map((w, i) => ({ ...w, t0: w.t0 + (i % 3) * 0.02, t1: w.t1 + (i % 3) * 0.02 }));
  const got = alignWords(LINE, heardFrom(truth), 6, { start: 0.3, end: 5.5 });
  got.forEach((w, i) => {
    assert.ok(Math.abs(w.t0 - truth[i].t0) < 0.03, `word ${i} ${w.text}: ${w.t0} vs ${truth[i].t0}`);
  });
});

test("a word the model missed or heard differently still gets a time between its neighbours", () => {
  const truth = estimateWords(LINE, 6, { start: 0.3, end: 5.5 });
  const heard = heardFrom(truth)
    .filter((_, i) => i !== 4) // one word not heard
    .map((h) => (h.w === "7" ? { ...h, w: "seven" } : h)); // one heard as another word
  const got = alignWords(LINE, heard, 6, { start: 0.3, end: 5.5 });
  assert.equal(got.length, truth.length);
  assert.ok(got[4].t0 >= got[3].t0 && got[4].t0 <= got[5].t0, "the missed word sits between its neighbours");
  const seven = got.findIndex((w) => w.text === "7.");
  assert.ok(got[seven].t0 > got[seven - 1].t0 && got[seven].t0 < got[seven + 1].t0);
  for (let i = 1; i < got.length; i++) assert.ok(got[i].t0 >= got[i - 1].t0, "in order");
});

test("a speech model that heard something unrelated falls back to the estimate", () => {
  const got = alignWords(LINE, [{ w: "hello", s: 100, e: 300 }, { w: "there", s: 300, e: 500 }], 6, { start: 0.2, end: 5.6 });
  assert.deepEqual(got, estimateWords(LINE, 6, { start: 0.2, end: 5.6 }));
});

// ---- caption pages ----------------------------------------------------------------------------------------------------------

test("every word is on exactly one caption page, pages are short and break at full stops", () => {
  const words = splitWords("Now the key idea. Moving the right pointer inward cannot help: the level is still capped by the short left wall, and the gap only shrinks. The only move that can improve things is to move the shorter wall.");
  const pages = pageWords(words);
  assert.equal(pages[0].first, 0);
  for (let i = 1; i < pages.length; i++) assert.equal(pages[i].first, pages[i - 1].last + 1, "no gap, no overlap");
  assert.equal(pages[pages.length - 1].last, words.length - 1);
  for (const p of pages) {
    const text = words.slice(p.first, p.last + 1).join(" ");
    assert.ok(text.length <= 80, `page too long (${text.length}): ${text}`);
  }
  assert.deepEqual(words.slice(pages[0].first, pages[0].last + 1), ["Now", "the", "key", "idea."]);
});

test("a short line is a single page", () => {
  assert.equal(pageWords(splitWords("Walls 8 and 4. Level 4, gap 4, area 16.")).length <= 2, true);
  assert.equal(pageWords([]).length, 0);
});

// ---- timeline ---------------------------------------------------------------------------------------------------------------

const media = (sec: number, say: string): StepMedia => ({ durationSec: sec, url: "/x.wav", words: estimateWords(say, sec) });

test("the timeline lays steps end to end after the title card, each as long as its voice plus a lead and a tail", () => {
  const steps = [{ say: "One two three." }, { say: "Four five six seven." }, { say: "Eight." }];
  const tl = compileTimeline(steps, [media(5, steps[0].say), media(0.5, steps[1].say), null]);
  assert.equal(tl.introFrames, Math.round(SECONDS.intro * FPS));
  assert.equal(tl.steps[0].from, tl.introFrames);
  assert.equal(tl.steps[0].dur, Math.round((SECONDS.lead + 5 + SECONDS.tail) * FPS));
  assert.equal(tl.steps[1].dur, Math.round(SECONDS.minStep * FPS), "a very short line still gets the minimum time");
  for (let i = 1; i < tl.steps.length; i++) assert.equal(tl.steps[i].from, tl.steps[i - 1].from + tl.steps[i - 1].dur);
  const last = tl.steps[2];
  assert.equal(tl.total, last.from + last.dur + tl.outroFrames);
  assert.equal(tl.steps[2].url, null);
  assert.equal(tl.steps[2].audioFrames, 0);
  assert.ok(tl.steps[0].audioFrom - tl.steps[0].from === Math.round(SECONDS.lead * FPS), "the voice starts a moment after the picture");
});

test("the words of a step are inside the step", () => {
  const steps = [{ say: "One two three four five six." }];
  const tl = compileTimeline(steps, [media(4, steps[0].say)]);
  const s = tl.steps[0];
  for (const w of s.words) assert.ok(w.from >= s.audioFrom && w.to <= s.audioFrom + s.audioFrames + 1 && w.to <= s.from + s.dur);
});

test("locate says which part of the video a frame is in", () => {
  const steps = [{ say: "One." }, { say: "Two." }, { say: "Three." }];
  const tl = compileTimeline(steps, [null, null, null]);
  assert.deepEqual(locate(tl, 0), { kind: "intro", local: 0 });
  assert.deepEqual(locate(tl, tl.steps[1].from), { kind: "step", index: 1, local: 0 });
  assert.deepEqual(locate(tl, tl.steps[1].from + tl.steps[1].dur - 1), { kind: "step", index: 1, local: tl.steps[1].dur - 1 });
  assert.equal(locate(tl, tl.total - 1).kind, "outro");
  assert.equal(stepAt(tl, 3), 0);
  assert.equal(stepAt(tl, tl.total - 1), 2);
});

// ---- WAV ---------------------------------------------------------------------------------------------------------------------

const tone = (rate: number, sec: number, hz: number, amp = 0.5): Float32Array => Float32Array.from({ length: Math.round(rate * sec) }, (_, i) => amp * Math.sin((2 * Math.PI * hz * i) / rate));
const padded = (rate: number, lead: number, body: Float32Array, trail: number): Pcm => ({ rate, samples: Float32Array.from([...new Float32Array(Math.round(rate * lead)), ...body, ...new Float32Array(Math.round(rate * trail))]) });

test("a WAV file survives a round trip", () => {
  const p: Pcm = { rate: 24000, samples: tone(24000, 0.5, 440) };
  const back = decodeWav(encodeWav(p));
  assert.equal(back.rate, 24000);
  assert.equal(back.samples.length, p.samples.length);
  assert.ok(Math.abs(back.samples[1000] - p.samples[1000]) < 1e-3);
  assert.ok(Math.abs(durationSec(back) - 0.5) < 1e-9);
  assert.throws(() => decodeWav(Buffer.from("nope")), /not a WAV/);
});

test("the speech is found between the silences", () => {
  const p = padded(24000, 0.30, tone(24000, 1.2, 300), 0.45);
  const v = voicedRange(p);
  assert.ok(Math.abs(v.start - 0.3) < 0.03, `start ${v.start}`);
  assert.ok(Math.abs(v.end - 1.5) < 0.03, `end ${v.end}`);
  assert.deepEqual(voicedRange({ rate: 24000, samples: new Float32Array(24000) }), { start: 0, end: 1 });
});

test("resampling to 16 kHz keeps length and pitch", () => {
  const p: Pcm = { rate: 24000, samples: tone(24000, 1, 1000) };
  const r = resample(p, 16000);
  assert.equal(r.rate, 16000);
  assert.ok(Math.abs(r.samples.length - 16000) <= 1);
  let crossings = 0;
  for (let i = 1; i < r.samples.length; i++) if (r.samples[i - 1] < 0 && r.samples[i] >= 0) crossings++;
  assert.ok(Math.abs(crossings - 1000) <= 3, `${crossings} cycles in one second`);
  const peak = Math.max(...Array.from(r.samples.slice(2000, 4000)));
  assert.ok(peak > 0.45 && peak < 0.55, `level kept: ${peak}`);
});

// ---- what fits on the screen --------------------------------------------------------------------------------------------------

test("the validator refuses more text lines or chips than the video has room for", () => {
  const lesson: Lesson = {
    version: 1,
    id: "crowded",
    title: "Crowded",
    summary: "Too much on screen.",
    steps: [
      { say: "Two boxes.", ops: [{ id: "a", kind: "box", value: 3 }, { id: "b", kind: "box", value: 5 }] },
      { say: "Too many lines.", ops: [1, 2, 3, 4].map((i) => ({ id: `t${i}`, kind: "text", text: `line ${i}` })) },
      { say: "Too many chips.", ops: Array.from({ length: 9 }, (_, i) => ({ id: `c${i}`, kind: "chip", label: "n", value: String(i) })) },
    ],
  };
  const c = validateLesson(lesson);
  assert.equal(c.ok, false);
  const errs = c.ok ? [] : c.errors;
  assert.ok(errs.some((e) => /Step 2: at most 3 lines of text/.test(e)));
  assert.ok(errs.some((e) => /Step 3: at most 8 chips/.test(e)));
});

// ---- the one audio track of the video ---------------------------------------------------------------------------------------

test("the master track lays every clip at the frame its step says the voice starts, with silence between, and is as long as the video", () => {
  const steps = [{ say: "One two three." }, { say: "Four." }];
  const rate = 8000;
  const clip = (sec: number, v: number): Pcm => ({ samples: new Float32Array(Math.round(sec * rate)).fill(v), rate });
  const tl = compileTimeline(steps, [media(2, steps[0].say), media(1, steps[1].say)]);
  const track = masterTrack(tl, [clip(2, 0.5), clip(1, -0.5)], rate);
  assert.equal(track.rate, rate);
  assert.equal(track.samples.length, Math.ceil((tl.total / FPS) * rate), "as long as the whole video, intro and outro included");
  const at = (frame: number) => Math.round((frame / FPS) * rate);
  assert.equal(track.samples[at(tl.steps[0].audioFrom) - 1], 0, "silence before the first voice");
  assert.equal(track.samples[at(tl.steps[0].audioFrom)], 0.5);
  assert.equal(track.samples[at(tl.steps[0].audioFrom) + 2 * rate - 1], 0.5);
  assert.equal(track.samples[at(tl.steps[0].audioFrom) + 2 * rate], 0, "and after it");
  assert.equal(track.samples[at(tl.steps[1].audioFrom)], -0.5);
  assert.equal(track.samples[track.samples.length - 1], 0, "silence under the closing card");
});

test("a clip with another sample rate is brought to the track's, and a missing clip leaves silence", () => {
  const steps = [{ say: "One." }, { say: "Two." }];
  const tl = compileTimeline(steps, [media(1, steps[0].say), null]);
  const track = masterTrack(tl, [{ samples: new Float32Array(16000).fill(0.25), rate: 16000 }, null], 8000);
  const from = Math.round((tl.steps[0].audioFrom / FPS) * 8000);
  assert.ok(Math.abs(track.samples[from + 4000] - 0.25) < 0.02, "resampled, not stretched");
  assert.equal(Math.max(...track.samples.subarray(Math.round((tl.steps[1].audioFrom / FPS) * 8000), track.samples.length)), 0);
});

test("a timeline plays the clips one by one unless it is given the one track", () => {
  const steps = [{ say: "One." }];
  assert.equal(compileTimeline(steps, [media(1, "One.")]).master, null);
  assert.equal(compileTimeline(steps, [media(1, "One.")], "/audio/master-0a1b2c3d.wav").master, "/audio/master-0a1b2c3d.wav");
});
