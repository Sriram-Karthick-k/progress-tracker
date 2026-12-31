// The spoken interviewer: Claude, driven as one long-lived `claude -p` process per round (server-only).
//
// Why one process: it keeps the whole conversation in its own memory, so each turn costs only the new message and the
// first sentence arrives in about 1.5 s (research.md R5, measured). The process has no tools, runs in an empty temporary
// folder of its own, uses the existing spending and time caps of lib/claude/claudeRun.ts, and streams its answer, which
// lib/interview/interviewSentences.ts cuts into sentences for the speaker.
//
// It also has to survive things going wrong, quietly:
//  - the process dies between turns, or before answering: it is rebuilt from the saved turns (the last 40, plus a short
//    summary of anything older) and the message is sent again, once;
//  - it keeps failing: that turn, and the rest of the round, run as single `claude -p` calls with the same history;
//  - the candidate talks over the interviewer: the reply is abandoned, but the process is still finishing it, so the next
//    message waits for that (briefly), and the process is replaced if it never ends.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { findClaude, killTree, runClaude, type Run, type RunOptions } from "../claude/claudeRun";
import type { WordMark } from "../english/englishWords";
import { SentenceSplitter, type ControlFlag, type SentenceEvent } from "./interviewSentences";
import { historyMessage, systemPrompt, type PromptJob, type PromptRound, type PromptSettings, type PromptTurn } from "./interviewPrompts";

export type BrainEvent =
  | { type: "sentence"; i: number; text: string }
  | { type: "control"; flag: ControlFlag }
  /** A word the partner taught (English practice), marked right after the sentence `after` that said it. */
  | ({ type: "word"; after: number } & WordMark)
  /** `partial`: the process ended before it finished; `text` is what was said in full sentences. */
  | { type: "done"; text: string; partial: boolean; ms: { firstSentence: number | null; total: number } };

export type BrainErrorCode = "claude_missing" | "claude_failed" | "timeout";

export class BrainError extends Error {
  constructor(
    readonly code: BrainErrorCode,
    message: string,
    readonly retryable: boolean,
  ) {
    super(message);
    this.name = "BrainError";
  }
}

export interface AskOptions {
  /** Aborting stops the stream for the caller (the candidate talked over the interviewer). */
  signal?: AbortSignal;
  /** The turns before this message, used only if the process has to be rebuilt. */
  history?: PromptTurn[];
}

export interface InterviewBrain {
  /** Sends one message and streams the reply. Throws a `BrainError` when no reply can be had. */
  ask(message: string, opts?: AskOptions): AsyncGenerator<BrainEvent>;
  /** Stops the process and removes its folder. */
  close(): void;
}

export interface BrainDeps {
  find: () => string | null;
  run: (o: RunOptions) => Run;
  makeDir: () => string;
  removeDir: (dir: string) => void;
  kill: (run: Run) => void;
  now: () => number;
}

const realDeps: BrainDeps = {
  find: findClaude,
  run: runClaude,
  makeDir: () => fs.mkdtempSync(path.join(os.tmpdir(), "interview-brain-")),
  removeDir: (dir) => {
    try {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      /* a temp folder: the system clears it eventually */
    }
  },
  kill: (run) => {
    run.end?.();
    if (run.child) killTree(run.child);
  },
  now: () => performance.now(),
};

const TURN_TIMEOUT_MS = 60_000; // no reply at all after this long: give up on the turn
const SETTLE_MS = 15_000; // how long the next message waits for an abandoned reply to finish
const SINGLE_RUN_MINUTES = 2;

type Proc = { run: Run; dir: string; dead: boolean; current: TurnState | null; stderr: string };

/** One message and its reply, filled in from the process's events no matter whether anybody is still reading. */
class TurnState {
  events: BrainEvent[] = [];
  error: BrainError | null = null;
  /** The failure happened before any speech: the turn can be sent again. */
  retry = false;
  finished = false;
  timer: NodeJS.Timeout | null = null;
  readonly done: Promise<void>;
  private finishNow!: () => void;
  private wake: (() => void) | null = null;
  private splitter = new SentenceSplitter();
  private spoken: string[] = [];
  private sawDelta = false;
  private firstAt: number | null = null;
  private readonly startedAt: number;

  constructor(
    readonly proc: Proc,
    private now: () => number,
  ) {
    this.startedAt = now();
    this.done = new Promise((r) => (this.finishNow = r));
  }

  get emitted() {
    return this.spoken.length;
  }

  /** Resolves when something new is available, the turn is over, or the caller gave up. */
  wait(signal?: AbortSignal): Promise<void> {
    return new Promise((resolve) => {
      if (signal?.aborted) return resolve();
      const go = () => {
        signal?.removeEventListener("abort", go);
        this.wake = null;
        resolve();
      };
      this.wake = go;
      signal?.addEventListener("abort", go, { once: true });
    });
  }

  private push(ev: BrainEvent) {
    this.events.push(ev);
    this.wake?.();
  }

  private emit(events: SentenceEvent[]) {
    for (const e of events) {
      if (e.type === "sentence") {
        this.firstAt ??= this.now();
        this.push({ type: "sentence", i: this.spoken.length, text: e.text });
        this.spoken.push(e.text);
      } else if (e.type === "word") this.push({ type: "word", after: Math.max(0, this.spoken.length - 1), word: e.word, meaning: e.meaning, example: e.example });
      else this.push({ type: "control", flag: e.flag });
    }
  }

  private finish() {
    if (this.finished) return;
    this.finished = true;
    if (this.timer) clearTimeout(this.timer);
    this.finishNow();
    this.wake?.();
  }

  private pushDone(partial: boolean) {
    const total = this.now() - this.startedAt;
    this.push({ type: "done", text: this.spoken.join(" "), partial, ms: { firstSentence: this.firstAt === null ? null : this.firstAt - this.startedAt, total } });
  }

  /** One output line from the process. */
  feed(ev: Record<string, any>) {
    if (this.finished) return;
    if (ev.type === "stream_event") {
      const d = ev.event;
      if (d?.type === "content_block_delta" && d.delta?.type === "text_delta" && typeof d.delta.text === "string") {
        this.sawDelta = true;
        this.emit(this.splitter.push(d.delta.text));
      }
    } else if (ev.type === "result") {
      if (ev.is_error || (ev.subtype && ev.subtype !== "success")) return this.die(`Claude reported an error (${ev.subtype ?? "error"}).`);
      if (!this.sawDelta && typeof ev.result === "string") this.emit(this.splitter.push(ev.result)); // no partial events: use the final text
      this.emit(this.splitter.end());
      this.pushDone(false);
      this.finish();
    }
  }

  /** The process ended or failed before the reply was complete. */
  die(reason: string) {
    if (this.finished) return;
    if (this.emitted > 0) this.pushDone(true); // keep what was already said; the unfinished sentence is dropped
    else {
      this.error = new BrainError("claude_failed", reason, true);
      this.retry = true;
    }
    this.finish();
  }

  fail(error: BrainError) {
    if (this.finished) return;
    this.error = error;
    this.finish();
  }
}

/** What the process is told and how long it may live. `systemPrompt` is asked for at every (re)start, so a rebuilt process sees what changed. */
export type BrainSetup = { systemPrompt: () => string; minutes: number };
type BrainTuning = { deps?: Partial<BrainDeps>; turnTimeoutMs?: number; settleMs?: number };

/** The spoken interviewer of a round of the Interview module. */
export function createBrain(
  opts: BrainTuning & {
    round: PromptRound;
    settings: PromptSettings;
    /** The job this interview is for, when it was made from a job description. */
    job?: PromptJob | null;
  },
): InterviewBrain {
  return createBrainWith({ systemPrompt: () => systemPrompt(opts.round, opts.settings, opts.job), minutes: opts.round.timeBoxMin }, opts);
}

/** A spoken partner with any system prompt (the English practice uses this one). */
export function createBrainWith(setup: BrainSetup, opts: BrainTuning = {}): InterviewBrain {
  const deps: BrainDeps = { ...realDeps, ...opts.deps };
  const turnTimeoutMs = opts.turnTimeoutMs ?? TURN_TIMEOUT_MS;
  const settleMs = opts.settleMs ?? SETTLE_MS;
  let persistent: Proc | null = null;
  let single = false; // the long-lived process kept failing: single calls from now on
  let current: TurnState | null = null;
  let closed = false;
  const live = new Set<Proc>();

  function launch(extra: Partial<RunOptions>, maxMinutes: number): Proc {
    const claude = deps.find();
    if (!claude) throw new BrainError("claude_missing", "The claude program was not found. Install Claude Code and sign in.", false);
    const dir = deps.makeDir();
    const proc: Proc = { run: { child: null, timer: null }, dir, dead: false, current: null, stderr: "" };
    live.add(proc);
    const gone = (why: string) => {
      proc.dead = true;
      live.delete(proc);
      deps.removeDir(dir);
      proc.current?.die(why);
    };
    proc.run = deps.run({
      claude,
      tools: "",
      systemPrompt: setup.systemPrompt(),
      effort: "low",
      includePartialMessages: true,
      cwd: dir,
      ...extra,
      maxMinutes,
      onEvent: (ev) => proc.current?.feed(ev),
      onClose: () => gone("The interviewer process ended."),
      onError: (m) => gone(m),
      onTimeout: () => {
        proc.dead = true;
      },
      onStderr: (s) => {
        proc.stderr = (proc.stderr + s).slice(-500);
      },
    });
    return proc;
  }

  function stop(proc: Proc) {
    if (persistent === proc) persistent = null;
    if (proc.dead && !live.has(proc)) return;
    proc.dead = true;
    deps.kill(proc.run);
  }

  function begin(proc: Proc): TurnState {
    const turn = new TurnState(proc, deps.now);
    proc.current = turn;
    current = turn;
    turn.timer = setTimeout(() => {
      if (turn.finished) return;
      stop(proc);
      turn.fail(new BrainError("timeout", "The interviewer took too long to answer.", true));
    }, turnTimeoutMs);
    turn.timer.unref?.();
    return turn;
  }

  const withHistory = (history: PromptTurn[], message: string) => {
    const block = historyMessage(history);
    return block ? `${block}\n${message}` : message;
  };

  function startPersistent(message: string, history: PromptTurn[], rebuild: boolean): TurnState {
    if (persistent && (rebuild || persistent.dead)) {
      stop(persistent);
      persistent = null;
    }
    const fresh = !persistent;
    const proc = persistent ?? (persistent = launch({ inputFormat: "stream-json" }, setup.minutes + 30));
    const turn = begin(proc);
    if (!(proc.run.send?.(fresh ? withHistory(history, message) : message) ?? false)) turn.die("The message could not be sent.");
    return turn;
  }

  function startSingle(message: string, history: PromptTurn[]): TurnState {
    const proc = launch({ prompt: withHistory(history, message) }, SINGLE_RUN_MINUTES);
    return begin(proc);
  }

  /** Before the next message: let an abandoned reply finish, or give up on its process. */
  async function settle() {
    const prev = current;
    if (!prev || prev.finished) return;
    let timer: NodeJS.Timeout | undefined;
    await Promise.race([prev.done, new Promise<void>((r) => (timer = setTimeout(r, settleMs)))]);
    if (timer) clearTimeout(timer);
    if (!prev.finished) {
      stop(prev.proc);
      prev.die("The previous reply never finished.");
    }
  }

  async function* consume(turn: TurnState, signal?: AbortSignal): AsyncGenerator<BrainEvent, "done" | "retry" | "aborted"> {
    let i = 0;
    for (;;) {
      while (i < turn.events.length) {
        const ev = turn.events[i++];
        yield ev;
        if (signal?.aborted) return "aborted";
        if (ev.type === "done") return "done";
      }
      if (turn.finished) break;
      await turn.wait(signal);
      if (signal?.aborted) return "aborted";
    }
    if (turn.error) {
      if (turn.retry && i === 0) return "retry";
      throw turn.error;
    }
    return "done";
  }

  return {
    async *ask(message, o = {}) {
      if (closed) throw new BrainError("claude_failed", "The interview is closed.", false);
      const history = o.history ?? [];
      await settle();
      let last: BrainError | null = null;
      for (let attempt = 0; attempt < 3; attempt++) {
        if (o.signal?.aborted) return;
        const useSingle = single || attempt === 2;
        if (useSingle) single = true;
        const turn = useSingle ? startSingle(message, history) : startPersistent(message, history, attempt === 1);
        const outcome = yield* consume(turn, o.signal);
        if (outcome !== "retry") return;
        last = turn.error;
      }
      throw last ?? new BrainError("claude_failed", "The interviewer could not be reached.", true);
    },

    close() {
      closed = true;
      current?.die("The interview is closed.");
      for (const proc of [...live]) stop(proc);
    },
  };
}

// ---------------------------------------------------------------------------------------------------------
// One brain per live round, kept between requests (the dev server reloads modules, so the map lives on globalThis).

type Entry = { brain: InterviewBrain; last: number };
const g = globalThis as unknown as { __interviewBrains?: Map<string, Entry> };
const brains = (g.__interviewBrains ??= new Map<string, Entry>());
const IDLE_MS = 45 * 60_000;

export function brainFor(key: string, make: () => InterviewBrain): InterviewBrain {
  const now = Date.now();
  for (const [k, e] of brains) {
    if (now - e.last > IDLE_MS) {
      e.brain.close();
      brains.delete(k);
    }
  }
  let entry = brains.get(key);
  if (!entry) brains.set(key, (entry = { brain: make(), last: now }));
  entry.last = now;
  return entry.brain;
}

export function closeBrain(key: string) {
  brains.get(key)?.brain.close();
  brains.delete(key);
}

/** Closes every brain of one loop (it was deleted, abandoned or finished). */
export function closeBrainsOfLoop(n: number) {
  for (const k of [...brains.keys()]) if (k.startsWith(`${n}:`)) closeBrain(k);
}
