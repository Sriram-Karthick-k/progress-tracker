// Server-only storage of the voice Interview module: plain JSON files under data/interviews/ (git-ignored).
//
//   data/interviews/meta.json            { nextN }  the next loop number; numbers are never reused after a delete
//   data/interviews/settings.json        the default LoopSettings (copied into each new loop)
//   data/interviews/profile.json         the Profile for the Final round
//   data/interviews/<n>/session.json     one Loop: rounds, turns, metrics, affect, scores
//   data/interviews/<n>/audio/*.wav      my voice only; written and served by the voice service
//
// Every write goes to a temp file first and is renamed into place, so a crash never leaves half a file
// (the same idea as lib/practice/practice.ts). Pure rules live in lib/interview/interviewState.ts; types in lib/interview/interviewTypes.ts.

import fs from "node:fs";
import path from "node:path";
import {
  DEFAULT_SETTINGS,
  EMPTY_PROFILE,
  LOOP_SCHEMA_VERSION,
  SNAPSHOTS_MAX,
  SNAPSHOT_CHARS_MAX,
  type Loop,
  type LoopSettings,
  type LoopSummary,
  type Profile,
  type PublicLoop,
  type PublicRound,
  type Round,
  type Workspace,
} from "./interviewTypes";

export const INTERVIEW_ROOT = path.join(process.cwd(), "data", "interviews");

const isLoopNumber = (n: number) => Number.isInteger(n) && n > 0;

export function writeJsonAtomic(file: string, data: unknown): void {
  const json = JSON.stringify(data, null, 2); // throws before any file is touched if the data cannot be serialised
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  try {
    fs.writeFileSync(tmp, json, "utf8");
    try {
      fs.renameSync(tmp, file);
    } catch {
      // Windows can refuse to replace a file that a scanner or an editor is holding for a moment.
      fs.writeFileSync(file, json, "utf8");
    }
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}

export function readJson<T>(file: string): T | null {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8")) as T;
  } catch {
    return null;
  }
}

/** At most SNAPSHOTS_MAX versions (the newest are kept), each at most SNAPSHOT_CHARS_MAX characters. */
export function capWorkspace(ws: Workspace): Workspace {
  const snaps = (ws.snapshots ?? []).slice(-SNAPSHOTS_MAX).map((s) => (s.content.length > SNAPSHOT_CHARS_MAX ? { ...s, content: s.content.slice(0, SNAPSHOT_CHARS_MAX) } : s));
  return { ...ws, snapshots: snaps };
}

export const HIDDEN_TITLE = "Hidden until the report";

/** A DSA round on a real problem whose title must stay hidden while the round has not been taken yet. */
const isBlind = (r: Round) => r.type === "dsa" && r.topic.kind === "problem" && (r.status === "pending" || r.status === "live");

/** What the browser may see: no hidden brief until the loop is done, and no title of a blind round until it is over. */
export function publicLoop(loop: Loop): PublicLoop {
  const rounds = loop.rounds.map((r): PublicRound => {
    const { brief, topic, ...rest } = r;
    const hide = isBlind(r);
    return {
      ...rest,
      ...(loop.status === "done" ? { brief } : {}),
      topic: hide ? { kind: topic.kind, ref: null, title: null, hints: [] } : topic,
    };
  });
  return { ...loop, rounds };
}

/** What the list and the hub show for a loop. Blind rounds that have not been taken keep their title hidden. */
export function summarize(loop: Loop): LoopSummary {
  return {
    n: loop.n,
    status: loop.status,
    preset: loop.preset,
    createdAt: loop.createdAt,
    finishedAt: loop.finishedAt,
    overall: loop.report?.overall ?? null,
    verdict: loop.report?.verdict ?? null,
    rounds: loop.rounds.map((r) => ({ type: r.type, status: r.status, score: r.score?.overall ?? null, title: isBlind(r) ? HIDDEN_TITLE : r.topic.title })),
    company: loop.job?.company ?? null,
    metrics: { wpmMedian: loop.report?.delivery.wpmMedian ?? null, fillerPer100: loop.report?.delivery.fillerPer100 ?? null, confidentShare: confidentShare(loop) },
  };
}

/** The part of the labelled moments of a finished report that read as confident; null without a report or any label. */
function confidentShare(loop: Loop): number | null {
  const counts = Object.values(loop.report?.emotion.distribution ?? {}) as number[];
  const total = counts.reduce((a, b) => a + b, 0);
  return total > 0 ? ((loop.report?.emotion.distribution.confident ?? 0) / total) : null;
}

export type Store = ReturnType<typeof createStore>;

/** A store rooted at `root`. The app uses the default one below; tests pass a temporary folder. */
export function createStore(root: string) {
  const loopDir = (n: number) => path.join(root, String(n));
  const sessionFile = (n: number) => path.join(loopDir(n), "session.json");
  const metaFile = path.join(root, "meta.json");

  function nextNumber(): number {
    const meta = readJson<{ nextN?: number }>(metaFile);
    const existing = fs.existsSync(root)
      ? fs.readdirSync(root).filter((d) => /^\d+$/.test(d)).map(Number)
      : [];
    const n = Math.max(meta?.nextN ?? 1, (existing.length ? Math.max(...existing) : 0) + 1);
    writeJsonAtomic(metaFile, { nextN: n + 1 });
    return n;
  }

  function readLoop(n: number): Loop | null {
    if (!isLoopNumber(n)) return null;
    const loop = readJson<Loop>(sessionFile(n));
    return loop && typeof loop === "object" && loop.n === n && Array.isArray(loop.rounds) ? loop : null;
  }

  function writeLoop(loop: Loop): void {
    if (!isLoopNumber(loop.n)) throw new Error("A loop needs a whole number n of 1 or more.");
    const capped: Loop = { ...loop, rounds: loop.rounds.map((r) => ({ ...r, workspace: capWorkspace(r.workspace) })) };
    writeJsonAtomic(sessionFile(loop.n), capped);
  }

  /** Give a new loop its number and schema version and save it. */
  function createLoop(init: Omit<Loop, "n" | "v">): Loop {
    const loop: Loop = { ...init, n: nextNumber(), v: LOOP_SCHEMA_VERSION };
    writeLoop(loop);
    return readLoop(loop.n) ?? loop;
  }

  function listLoops(): Loop[] {
    if (!fs.existsSync(root)) return [];
    return fs
      .readdirSync(root)
      .filter((d) => /^\d+$/.test(d))
      .map((d) => readLoop(Number(d)))
      .filter((l): l is Loop => l !== null)
      .sort((a, b) => b.n - a.n);
  }

  /** Loops that can be resumed: lobby passed, running, or paused. */
  function listResumable(): Loop[] {
    return listLoops().filter((l) => l.status === "ready" || l.status === "live" || l.status === "paused");
  }

  /** Remove a loop's folder (session and audio). The number is not handed out again. */
  function deleteLoop(n: number): boolean {
    if (!isLoopNumber(n) || !fs.existsSync(loopDir(n))) return false;
    fs.rmSync(loopDir(n), { recursive: true, force: true });
    return true;
  }

  function audioDir(n: number): string {
    if (!isLoopNumber(n)) throw new Error("A loop needs a whole number n of 1 or more.");
    return path.join(loopDir(n), "audio");
  }

  function readSettings(): LoopSettings {
    return { ...DEFAULT_SETTINGS, ...(readJson<Partial<LoopSettings>>(path.join(root, "settings.json")) ?? {}) };
  }
  function writeSettings(s: LoopSettings): void {
    writeJsonAtomic(path.join(root, "settings.json"), s);
  }
  function readProfile(): Profile {
    return { ...EMPTY_PROFILE, ...(readJson<Partial<Profile>>(path.join(root, "profile.json")) ?? {}) };
  }
  function writeProfile(p: Profile): void {
    writeJsonAtomic(path.join(root, "profile.json"), p);
  }

  return { root, createLoop, readLoop, writeLoop, listLoops, listResumable, deleteLoop, audioDir, publicLoop, readSettings, writeSettings, readProfile, writeProfile };
}

/** The store the app uses. */
export const store = createStore(INTERVIEW_ROOT);
