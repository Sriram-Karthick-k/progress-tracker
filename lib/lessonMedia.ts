// Server-only: the voice-over of a lesson, made once and kept.
//
// For every line: the voice engine speaks it (POST /v1/tts), the speech model listens to the clip for the time of each
// word (POST /v1/stt/file, used for the highlighted captions), and both are saved in data/lessons/<id>/: the clip as
// clip-<hash>.wav and everything else in manifest.json. A clip is named and found by the hash of its TEXT, so it is made
// exactly once: editing other steps, moving a step, inserting one or restarting the app never makes a clip again, and an old
// clip is never deleted (change a line back and its clip is simply there). Only a line nobody has spoken before is made.
// data/ is not committed, so a clone of the repo makes its own voice-over the first time a lesson is opened.
//
// The page asks /api/lessons/<id>/media: "building" with a count while this runs, "ready" with every step's length and word
// times when it is done. Building needs the voice engine on this PC; playing what was built works from any device.

import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { alignWords, estimateWords, type Heard, type WordTime } from "./lesson/align";
import { masterTrack } from "./lesson/master";
import { FPS, SECONDS, compileTimeline } from "./lesson/timeline";
import type { AnyLesson as Lesson } from "./lesson/types";
import { decodeWav, durationSec, encodeWav, resample, voicedRange } from "./lesson/wav";
import { needsStart, startVoice, voiceStatus } from "./voiceEngine";

const ROOT = path.join(process.cwd(), "data", "lessons");
const MADE = "v1"; // change when the way clips are made changes, so every clip is made again

export type StepMediaDto = { file: string; durationSec: number; words: WordTime[]; aligned: boolean };
export type MediaStatus = {
  state: "missing" | "building" | "ready" | "error";
  done: number;
  total: number;
  error?: string;
  steps: (StepMediaDto | null)[];
  /** When ready: the one audio file of the whole video (master-<hash>.wav, served like a clip), so the player fetches audio once. */
  master?: string;
};

type Manifest = { version: 2; clips: Record<string, StepMediaDto> }; // keyed by the hash of the line
type Job = { done: number; total: number; error?: string; running: boolean; cancelled?: boolean };
const jobs = ((globalThis as unknown as { __lessonJobs?: Map<string, Job> }).__lessonJobs ??= new Map<string, Job>());

export const hashOf = (say: string) => createHash("sha1").update(`${MADE}\n${say}`).digest("hex").slice(0, 8);
const dirOf = (slug: string) => path.join(ROOT, slug);
const manifestFile = (slug: string) => path.join(dirOf(slug), "manifest.json");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The manifest; the first version (keyed by step number, each entry with its hash) is read as it is, so no clip is made again. */
function readManifest(slug: string): Manifest {
  try {
    const m = JSON.parse(fs.readFileSync(manifestFile(slug), "utf8")) as { version?: number; clips?: Manifest["clips"]; steps?: Record<string, StepMediaDto & { hash: string }> };
    if (m.version === 2 && m.clips) return { version: 2, clips: m.clips };
    if (m.version === 1 && m.steps) {
      const clips: Manifest["clips"] = {};
      for (const { hash, ...dto } of Object.values(m.steps)) clips[hash] = dto;
      return { version: 2, clips };
    }
  } catch {
    // no manifest yet
  }
  return { version: 2, clips: {} };
}

function writeManifest(slug: string, m: Manifest) {
  fs.mkdirSync(dirOf(slug), { recursive: true });
  const tmp = `${manifestFile(slug)}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(m));
  fs.renameSync(tmp, manifestFile(slug));
}

/** The clip of a line if it was made for this very text and the file is still there. */
function valid(slug: string, m: Manifest, say: string): StepMediaDto | null {
  const e = m.clips[hashOf(say)];
  return e && fs.existsSync(path.join(dirOf(slug), e.file)) ? e : null;
}

const masterName = (lesson: Lesson) =>
  `master-${createHash("sha1").update(`${MADE}\nmaster\n${FPS}\n${JSON.stringify(SECONDS)}\n${lesson.steps.map((s) => hashOf(s.say)).join(",")}`).digest("hex").slice(0, 8)}.wav`;

/**
 * The one audio file of the whole video, made from the step clips once they are all there (a few hundred milliseconds) and kept:
 * its name carries a hash of every line and of the timing, so it is made again only when a line changes. Null when a clip is missing.
 * Older masters of the lesson are removed; the clips themselves never are.
 */
function ensureMaster(slug: string, lesson: Lesson, m: Manifest): string | null {
  const clips = lesson.steps.map((s) => valid(slug, m, s.say));
  if (!clips.length || clips.some((c) => !c)) return null;
  const name = masterName(lesson);
  const file = path.join(dirOf(slug), name);
  if (fs.existsSync(file)) return name;
  try {
    const timeline = compileTimeline(lesson.steps, clips.map((c) => ({ durationSec: c!.durationSec, words: c!.words, url: "" })));
    const pcms = clips.map((c) => decodeWav(fs.readFileSync(path.join(dirOf(slug), c!.file))));
    const tmp = `${file}.tmp`;
    fs.writeFileSync(tmp, encodeWav(masterTrack(timeline, pcms, pcms[0].rate)));
    fs.renameSync(tmp, file);
    for (const f of fs.readdirSync(dirOf(slug))) if (/^master-[0-9a-f]{8}\.wav$/.test(f) && f !== name) fs.rmSync(path.join(dirOf(slug), f), { force: true });
    return name;
  } catch {
    return null; // the player then plays the clips one by one, as before
  }
}

export function mediaStatus(slug: string, lesson: Lesson): MediaStatus {
  const m = readManifest(slug);
  const steps = lesson.steps.map((s) => valid(slug, m, s.say));
  const done = steps.filter(Boolean).length;
  const job = jobs.get(slug);
  if (job?.running) return { state: "building", done: job.done, total: steps.length, steps };
  if (done === steps.length) return { state: "ready", done, total: steps.length, steps, master: ensureMaster(slug, lesson, m) ?? undefined };
  if (job?.error) return { state: "error", done, total: steps.length, error: job.error, steps };
  return { state: "missing", done, total: steps.length, steps };
}

/** True while the voice-over of this lesson is being made. */
export const isBuilding = (slug: string): boolean => jobs.get(slug)?.running === true;

/**
 * Deletes the saved voice-over of a lesson: its own folder in data/lessons, nothing else. Used when the lesson is deleted.
 * A voice-over that is still being made is stopped first (the builder checks the flag before it writes anything), so a video
 * opened a moment ago can be deleted at once and nothing is written back after the folder is gone.
 */
export function removeMedia(slug: string): { ok: true } | { ok: false; error: string } {
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) return { ok: false, error: "That is not a lesson id." };
  const running = jobs.get(slug);
  if (running?.running) {
    running.cancelled = true;
    running.running = false;
  }
  const dir = dirOf(slug);
  if (path.dirname(dir) !== ROOT) return { ok: false, error: "That is not a lesson id." };
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch (e) {
    return { ok: false, error: `The saved voice-over could not be deleted: ${(e as Error).message}` };
  }
  jobs.delete(slug);
  return { ok: true };
}

/** Where a clip file is on disk, only for names this module makes. */
export function clipPath(slug: string, file: string): string | null {
  if (!/^(clip|step-\d{2}|master)-[0-9a-f]{8}\.wav$/.test(file)) return null;
  const p = path.join(dirOf(slug), file);
  return fs.existsSync(p) ? p : null;
}

// ---- making it ------------------------------------------------------------------------------------------------------------

type Engine = { url: string; token: string };

async function ensureEngine(appPort: number): Promise<Engine> {
  if (needsStart()) await startVoice(appPort);
  const end = Date.now() + 120_000;
  while (Date.now() < end) {
    const st = await voiceStatus();
    if (st.state === "ready" && st.url && st.token) return { url: st.url, token: st.token };
    if (st.state === "error" || st.state === "not-set-up") throw new Error(st.detail || "The voice engine is not available.");
    await sleep(1000);
  }
  throw new Error("The voice engine did not become ready in time.");
}

async function speak(engine: Engine, text: string): Promise<Buffer> {
  const res = await fetch(`${engine.url}/v1/tts`, {
    method: "POST",
    headers: { "X-Voice-Token": engine.token, "Content-Type": "application/json" },
    body: JSON.stringify({ text, speed: 1 }),
    signal: AbortSignal.timeout(90_000),
  });
  if (res.status !== 200) throw new Error(`The voice engine could not speak a line (${res.status}).`);
  return Buffer.from(await res.arrayBuffer());
}

/** What the speech model hears in a clip, word by word; empty when it cannot be asked (the captions are then estimated). */
async function listen(engine: Engine, wav: Buffer): Promise<Heard[]> {
  try {
    const small = encodeWav(resample(decodeWav(wav), 16000));
    const res = await fetch(`${engine.url}/v1/stt/file`, {
      method: "POST",
      headers: { "X-Voice-Token": engine.token, "Content-Type": "audio/wav" },
      body: new Uint8Array(small),
      signal: AbortSignal.timeout(60_000),
    });
    if (res.status !== 200) return [];
    const body = (await res.json()) as { words?: { w: string; s: number; e: number }[] };
    return (body.words ?? []).map((w) => ({ w: w.w, s: w.s, e: w.e }));
  } catch {
    return [];
  }
}

export function startBuild(slug: string, lesson: Lesson, appPort: number): MediaStatus {
  const status = mediaStatus(slug, lesson);
  if (status.state === "ready" || status.state === "building") return status;
  const job: Job = { done: status.done, total: lesson.steps.length, running: true };
  jobs.set(slug, job);
  void (async () => {
    try {
      const engine = await ensureEngine(appPort);
      for (const step of lesson.steps) {
        if (job.cancelled) return; // the video was deleted meanwhile
        const manifest = readManifest(slug);
        if (valid(slug, manifest, step.say)) continue; // made before (maybe for another step with the same words): never again
        const wav = await speak(engine, step.say);
        const pcm = decodeWav(wav);
        const seconds = durationSec(pcm);
        const voiced = voicedRange(pcm);
        const heard = await listen(engine, wav);
        if (job.cancelled) return; // deleted while the engine was speaking: write nothing
        const aligned = heard.length > 0;
        const words = aligned ? alignWords(step.say, heard, seconds, voiced) : estimateWords(step.say, seconds, voiced);

        const hash = hashOf(step.say);
        const file = `clip-${hash}.wav`;
        fs.mkdirSync(dirOf(slug), { recursive: true });
        fs.writeFileSync(path.join(dirOf(slug), file), wav);
        manifest.clips[hash] = { file, durationSec: Math.round(seconds * 1000) / 1000, words, aligned };
        writeManifest(slug, manifest);
        job.done++;
      }
    } catch (e) {
      job.error = (e as Error).message;
    } finally {
      job.running = false;
    }
  })();
  return mediaStatus(slug, lesson);
}
