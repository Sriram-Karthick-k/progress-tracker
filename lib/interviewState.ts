// The rules of a loop, a round and a turn (specs/001-interview-module/data-model.md State transitions). Pure and
// client-safe: every function takes a value and returns a new one, or a plain-text refusal. Nothing mutates its input.
// The API routes call these before they write, and answer 409 with the refusal text when one comes back.

import { WORKSPACE_FOR_ROUND, type Loop, type LoopStatus, type Round, type RoundStatus, type RoundType, type Topic, type Turn } from "./interviewTypes";

export type Result<T> = { ok: true; value: T } | { ok: false; refusal: string };
const ok = <T>(value: T): Result<T> => ({ ok: true, value });
const no = <T>(refusal: string): Result<T> => ({ ok: false, refusal });

// ---------------------------------------------------------------------------------------------------------
// Allowed moves

const LOOP_MOVES: Record<LoopStatus, LoopStatus[]> = {
  draft: ["ready", "abandoned"],
  ready: ["live", "abandoned"],
  live: ["paused", "analyzing", "abandoned"],
  paused: ["live", "abandoned"],
  analyzing: ["done", "abandoned"],
  done: [],
  abandoned: [],
};

const ROUND_MOVES: Record<RoundStatus, RoundStatus[]> = {
  pending: ["live", "skipped"],
  live: ["break"], // a started round is finished or the loop is abandoned; it never goes back to pending
  break: ["done"],
  done: [],
  skipped: [],
};

export const canLoopTransition = (from: LoopStatus, to: LoopStatus) => LOOP_MOVES[from].includes(to);
export const canRoundTransition = (from: RoundStatus, to: RoundStatus) => ROUND_MOVES[from].includes(to);

// ---------------------------------------------------------------------------------------------------------
// Loop

export function setLoopStatus(loop: Loop, to: LoopStatus, now: string): Result<Loop> {
  if (!canLoopTransition(loop.status, to)) return no(`The loop is ${loop.status}, so it cannot become ${to}.`);
  return ok({
    ...loop,
    status: to,
    startedAt: to === "live" && !loop.startedAt ? now : loop.startedAt,
    finishedAt: to === "done" ? now : loop.finishedAt,
  });
}

/** Abandon from any state before done. Nothing is deleted. */
export function abandonLoop(loop: Loop, now: string): Result<Loop> {
  return setLoopStatus(loop, "abandoned", now);
}

/** The last round was analysed: analyzing becomes done. */
export function finishLoop(loop: Loop, now: string): Result<Loop> {
  return setLoopStatus(loop, "done", now);
}

/** A live loop with no pending and no live round left moves on to analyzing. Anything else is returned as it is. */
export function settleLoop(loop: Loop, now: string): Loop {
  if (loop.status !== "live") return loop;
  if (loop.rounds.some((r) => r.status === "pending" || r.status === "live")) return loop;
  const moved = setLoopStatus(loop, "analyzing", now);
  return moved.ok ? moved.value : loop;
}

// ---------------------------------------------------------------------------------------------------------
// Rounds

/** A round that has not started: empty workspace for its type, nothing said, nothing scored. */
export function newRound(init: { i: number; type: RoundType; topic: Topic; brief: string; timeBoxMin: number }): Round {
  const kind = WORKSPACE_FOR_ROUND[init.type];
  return {
    i: init.i,
    type: init.type,
    status: "pending",
    topic: init.topic,
    timeBoxMin: init.timeBoxMin,
    elapsedSec: 0,
    startedAt: null,
    endedAt: null,
    brief: init.brief,
    workspace: { kind, language: kind === "code" ? "java" : null, content: "", snapshots: [] },
    turns: [],
    hintsUsed: 0,
    metrics: null,
    affect: [],
    score: null,
    analysis: "none",
  };
}

function withRound(loop: Loop, i: number, change: (r: Round) => Round): Loop {
  return { ...loop, rounds: loop.rounds.map((r) => (r.i === i ? change(r) : r)) };
}

const find = (loop: Loop, i: number) => loop.rounds.find((r) => r.i === i);
const label = (r: Round) => `Round ${r.i + 1}`;

export function startRound(loop: Loop, i: number, now: string): Result<Loop> {
  const r = find(loop, i);
  if (!r) return no(`There is no round ${i + 1} in this loop.`);
  if (loop.status !== "live") return no(`The loop is ${loop.status}; a round can only start while it is live.`);
  const live = loop.rounds.find((x) => x.status === "live");
  if (live) return no(`${label(live)} is already live. Only one round can be live at a time.`);
  if (!canRoundTransition(r.status, "live")) return no(`${label(r)} is ${r.status}, so it cannot start.`);
  const next = withRound(loop, i, (x) => ({ ...x, status: "live", startedAt: now }));
  return ok({ ...next, currentRound: i });
}

/** The round the loop is up to: the first one still to play. When none is left it stays where it was. */
function pointAtNext(loop: Loop): Loop {
  const next = [...loop.rounds].sort((a, b) => a.i - b.i).find((r) => r.status === "pending" || r.status === "live");
  return next ? { ...loop, currentRound: next.i } : loop;
}

/** live to break. If nothing is left to run, the loop moves on to analyzing. */
export function endRound(loop: Loop, i: number, now: string): Result<Loop> {
  const r = find(loop, i);
  if (!r) return no(`There is no round ${i + 1} in this loop.`);
  if (loop.status !== "live") return no(`The loop is ${loop.status}. Resume it before ending the round.`);
  if (!canRoundTransition(r.status, "break")) return no(`${label(r)} is ${r.status}, so it cannot be ended.`);
  return ok(pointAtNext(settleLoop(withRound(loop, i, (x) => ({ ...x, status: "break", endedAt: now })), now)));
}

/** break to done, once the analysis of the round has finished. */
export function completeRound(loop: Loop, i: number): Result<Loop> {
  const r = find(loop, i);
  if (!r) return no(`There is no round ${i + 1} in this loop.`);
  if (!canRoundTransition(r.status, "done")) return no(`${label(r)} is ${r.status}, so it cannot be completed.`);
  return ok(withRound(loop, i, (x) => ({ ...x, status: "done" })));
}

export function skipRound(loop: Loop, i: number, now = new Date().toISOString()): Result<Loop> {
  const r = find(loop, i);
  if (!r) return no(`There is no round ${i + 1} in this loop.`);
  if (!canRoundTransition(r.status, "skipped")) return no(`${label(r)} is ${r.status}, so it cannot be skipped.`);
  return ok(pointAtNext(settleLoop(withRound(loop, i, (x) => ({ ...x, status: "skipped" })), now)));
}

/** The round clock runs only while both the loop and the round are live. Fractions are rounded to whole seconds. */
export function addElapsed(loop: Loop, i: number, seconds: number): Result<Loop> {
  const r = find(loop, i);
  if (!r) return no(`There is no round ${i + 1} in this loop.`);
  if (!Number.isFinite(seconds) || seconds < 0) return no("Elapsed time must be zero or more seconds.");
  if (loop.status !== "live" || r.status !== "live") return no("The clock only runs while the round is live.");
  return ok(withRound(loop, i, (x) => ({ ...x, elapsedSec: x.elapsedSec + Math.round(seconds) })));
}

// ---------------------------------------------------------------------------------------------------------
// Turns

export function appendTurn(round: Round, turn: Turn): Result<Round> {
  if (round.status !== "live") return no(`${label(round)} is ${round.status}; turns are only added while it is live.`);
  const last = round.turns[round.turns.length - 1];
  if (!Number.isInteger(turn.k) || turn.k < 0) return no("A turn number must be a whole number, 0 or more.");
  if (last && turn.k <= last.k) return no(`Turn ${turn.k} must come after turn ${last.k}; turns are append only.`);
  if (!(turn.t0 >= 0) || !(turn.t1 >= turn.t0)) return no("A turn must start at 0 or later and end after it starts.");
  if (last) {
    const earliest = turn.bargeIn ? last.t0 : last.t1;
    if (turn.t0 < earliest) return no(turn.bargeIn ? "A barge-in cannot start before the turn it interrupts." : "Turns may only overlap when one interrupts the other.");
  }
  if (typeof turn.text !== "string") return no("A turn needs text.");
  const mineByVoice = turn.who === "me" && turn.source === "voice";
  if (turn.words && !mineByVoice) return no("Word timings are only kept for my spoken turns.");
  if (turn.audio && !mineByVoice) return no("Audio is only kept for my spoken turns.");
  if (turn.words) {
    for (let j = 0; j < turn.words.length; j++) {
      const w = turn.words[j];
      if (!(w.e >= w.s)) return no("A word must end after it starts.");
      if (j > 0 && w.s < turn.words[j - 1].s) return no("Words must be in the order they were spoken.");
    }
  }
  return ok({ ...round, turns: [...round.turns, turn] });
}
