// What the Interview API routes decide, as pure functions (server-side, no IO): reading a request body into a checked
// value, and applying it to a loop. The routes only add the parts that touch the outside world (files, the Claude
// process, the stream). Anything refused comes back as plain text for a 400, 409 or 422 answer.

import { addElapsed, abandonLoop, appendTurn, endRound, setLoopStatus, skipRound, startRound, type Result } from "./interviewState";
import { workspaceView } from "./interviewScene";
import { turnSignals } from "./interviewMetrics";
import { emotionSummary } from "./interviewReport";
import type { InterviewEvent } from "./interviewPrompts";
import { AFFECT_LABELS, SNAPSHOTS_MAX, TURN_SOURCES, isOneOf, type AffectLabel, type Loop, type Round, type Turn, type TurnSource, type Word } from "./interviewTypes";

/** A request body that cannot be used. `status` is 400 (not the right shape) unless it says 422 (right shape, refused content). */
export type Invalid = { ok: false; error: string; status?: 400 | 422 };
export type Parsed<T> = { ok: true; value: T } | Invalid;
const bad = (error: string, status?: 422): Invalid => ({ ok: false, error, ...(status ? { status } : {}) });

const MAX_TURN_CHARS = 4000;
// a whiteboard scene is JSON with every property of every element, so a busy board is far bigger than the same board in words
const MAX_WORKSPACE_CHARS = 500_000;
const MAX_NOTES_CHARS = 20_000;
const MAX_WORDS = 3000;
const MAX_DAY_S = 24 * 3600;
const SNAPSHOT_EVERY_MS = 30_000;
const CLOCK_SLACK_S = 5; // the page's clock may run a few seconds ahead of the server's
export const WORKSPACE_LANGUAGES = ["java", "python", "javascript", "cpp"] as const;
export const INTERVIEW_EVENTS = ["start", "hint", "repeat", "think", "end-time", "nudge"] as const satisfies readonly InterviewEvent[];

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isWhole = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0 && v < 1000;
const isMs = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= MAX_DAY_S * 1000;

/** `elapsedSec` is optional everywhere: the page's round clock, in seconds. */
function parseElapsed(body: Record<string, unknown>): Parsed<number | undefined> {
  if (body.elapsedSec === undefined) return { ok: true, value: undefined };
  const v = body.elapsedSec;
  if (typeof v !== "number" || !Number.isFinite(v) || v < 0 || v > MAX_DAY_S) return bad("elapsedSec must be a number of seconds, 0 or more.");
  return { ok: true, value: v };
}

// ---------------------------------------------------------------------------------------------------------
// PATCH /api/interview/{n}

export type PatchAction =
  | { action: "ready" | "start" | "pause" | "resume" | "abandon"; elapsedSec?: number }
  | { action: "round.start" | "round.skip"; round: number }
  | { action: "round.end"; round: number; reason: "done" | "timeout" | "manual"; elapsedSec?: number }
  | { action: "workspace"; round: number; content: string; language: string | null; text?: string; elapsedSec?: number }
  | { action: "override"; round: number; k: number; label: AffectLabel | null }
  | { action: "reanalyze"; round: number | null };

export function parsePatch(body: unknown): Parsed<PatchAction> {
  if (!isObject(body)) return bad("The request body must be a JSON object.");
  const elapsed = parseElapsed(body);
  if (!elapsed.ok) return elapsed;
  const withElapsed = elapsed.value === undefined ? {} : { elapsedSec: elapsed.value };
  switch (body.action) {
    case "ready":
    case "start":
    case "pause":
    case "resume":
    case "abandon":
      return { ok: true, value: { action: body.action, ...withElapsed } };
    case "round.start":
    case "round.skip":
      return isWhole(body.round) ? { ok: true, value: { action: body.action, round: body.round } } : bad("round must be a whole number.");
    case "round.end": {
      if (!isWhole(body.round)) return bad("round must be a whole number.");
      const reason = body.reason ?? "manual";
      if (reason !== "done" && reason !== "timeout" && reason !== "manual") return bad("reason must be done, timeout or manual.");
      return { ok: true, value: { action: "round.end", round: body.round, reason, ...withElapsed } };
    }
    case "workspace": {
      if (!isWhole(body.round)) return bad("round must be a whole number.");
      if (typeof body.content !== "string") return bad("content must be text.");
      if (body.content.length > MAX_WORKSPACE_CHARS) return bad(`The workspace is limited to ${MAX_WORKSPACE_CHARS} characters.`, 422);
      const language = body.language ?? null;
      if (language !== null && !isOneOf(WORKSPACE_LANGUAGES, language)) return bad("language must be java, python, javascript or cpp.");
      if (body.text !== undefined && typeof body.text !== "string") return bad("text must be text.");
      if (typeof body.text === "string" && body.text.length > MAX_NOTES_CHARS) return bad(`The notes are limited to ${MAX_NOTES_CHARS} characters.`, 422);
      return { ok: true, value: { action: "workspace", round: body.round, content: body.content, language, ...(typeof body.text === "string" ? { text: body.text } : {}), ...withElapsed } };
    }
    case "override": {
      if (!isWhole(body.round) || !isWhole(body.k)) return bad("round and k must be whole numbers.");
      const label = body.label ?? null;
      if (label !== null && !isOneOf(AFFECT_LABELS, label)) return bad(`label must be one of: ${AFFECT_LABELS.join(", ")}, or null.`);
      return { ok: true, value: { action: "override", round: body.round, k: body.k, label } };
    }
    case "reanalyze": {
      if (body.round !== null && !isWhole(body.round)) return bad("round must be a whole number, or null for the whole interview.");
      return { ok: true, value: { action: "reanalyze", round: body.round } };
    }
    default:
      return bad("Unknown action.");
  }
}

/** Takes the round clock the page reports, never beyond what the wall clock allows and never backwards. */
function reportElapsed(loop: Loop, i: number | null, total: number | undefined, now: string): Loop {
  if (total === undefined || loop.status !== "live") return loop;
  const r = i === null ? loop.rounds.find((x) => x.status === "live") : loop.rounds.find((x) => x.i === i);
  if (!r || r.status !== "live") return loop;
  const wall = r.startedAt ? (Date.parse(now) - Date.parse(r.startedAt)) / 1000 + CLOCK_SLACK_S : total;
  const delta = Math.round(Math.min(total, wall)) - r.elapsedSec;
  if (delta <= 0) return loop;
  const moved = addElapsed(loop, r.i, delta);
  return moved.ok ? moved.value : loop;
}

const refuse = <T>(refusal: string): Result<T> => ({ ok: false, refusal });

/** My correction of one emotion estimate. The estimate itself stays; the report's emotion numbers are counted again. */
function overrideAffect(loop: Loop, a: { round: number; k: number; label: AffectLabel | null }): Result<Loop> {
  if (loop.status !== "done") return refuse("Emotions can be corrected once the interview is analysed.");
  const r = loop.rounds.find((x) => x.i === a.round);
  if (!r) return refuse(`There is no round ${a.round + 1} in this loop.`);
  const s = r.affect.find((x) => x.k === a.k);
  if (!s) return refuse(`Turn ${a.k + 1} of round ${a.round + 1} has no emotion estimate.`);
  const override = a.label === s.label ? null : a.label;
  const rounds = loop.rounds.map((x) => (x.i === a.round ? { ...x, affect: x.affect.map((y) => (y.k === a.k ? { ...y, override } : y)) } : x));
  if (!loop.report) return { ok: true, value: { ...loop, rounds } };
  const shown = override ?? s.label;
  const { distribution, timeline } = emotionSummary(rounds);
  const moments = loop.report.emotion.moments.map((m) => (m.round === a.round && m.k === a.k ? { ...m, label: shown } : m));
  return { ok: true, value: { ...loop, rounds, report: { ...loop.report, emotion: { ...loop.report.emotion, distribution, timeline, moments } } } };
}

/** A re-analysis changes nothing here; it is only checked. The route starts the job. */
function checkReanalyze(loop: Loop, round: number | null): Result<Loop> {
  if (loop.status !== "analyzing" && loop.status !== "done") return refuse(`The interview is ${loop.status}; it can be analysed again once every round is played.`);
  if (round === null) return { ok: true, value: loop };
  const r = loop.rounds.find((x) => x.i === round);
  if (!r) return refuse(`There is no round ${round + 1} in this loop.`);
  if (r.status === "pending" || r.status === "live" || r.status === "skipped") return refuse(`Round ${round + 1} has not been played, so there is nothing to analyse.`);
  return { ok: true, value: loop };
}

export function applyPatch(loop: Loop, a: PatchAction, now: string): Result<Loop> {
  switch (a.action) {
    case "override":
      return overrideAffect(loop, a);
    case "reanalyze":
      return checkReanalyze(loop, a.round);
    case "ready":
      return setLoopStatus(loop, "ready", now);
    case "start":
      return setLoopStatus(loop, "live", now);
    case "resume":
      return setLoopStatus(loop, "live", now);
    case "pause":
      return setLoopStatus(reportElapsed(loop, null, a.elapsedSec, now), "paused", now);
    case "abandon":
      return abandonLoop(loop, now);
    case "round.start":
      return startRound(loop, a.round, now);
    case "round.skip":
      if (loop.status !== "live") return refuse(`The interview is ${loop.status}. Resume it before skipping a round.`);
      return skipRound(loop, a.round, now);
    case "round.end":
      return endRound(reportElapsed(loop, a.round, a.elapsedSec, now), a.round, now);
    case "workspace": {
      const r = loop.rounds.find((x) => x.i === a.round);
      if (!r) return refuse(`There is no round ${a.round + 1} in this loop.`);
      if (r.workspace.kind === "none") return refuse("This round has no workspace.");
      if (loop.status !== "live" || r.status !== "live") return refuse("The workspace is only saved while the round is live.");
      const ticked = reportElapsed(loop, a.round, a.elapsedSec, now);
      const cur = ticked.rounds.find((x) => x.i === a.round)!;
      const t = cur.elapsedSec * 1000;
      const last = cur.workspace.snapshots[cur.workspace.snapshots.length - 1];
      const notes = a.text ?? cur.workspace.text;
      // the history keeps what the interviewer was shown: for a whiteboard its words, not the whole scene file
      const view = workspaceView({ kind: cur.workspace.kind, content: a.content, text: notes });
      const take = view !== (last?.content ?? "") && (!last || t - last.t >= SNAPSHOT_EVERY_MS);
      const snapshots = take ? [...cur.workspace.snapshots, { t, content: view }].slice(-SNAPSHOTS_MAX) : cur.workspace.snapshots;
      const workspace = { ...cur.workspace, content: a.content, language: a.language, ...(notes !== undefined ? { text: notes } : {}), snapshots };
      return { ok: true, value: { ...ticked, rounds: ticked.rounds.map((x) => (x.i === a.round ? { ...x, workspace } : x)) } };
    }
  }
}

// ---------------------------------------------------------------------------------------------------------
// POST /api/interview/{n}/turn

export type MyTurnInput = { text: string; source: TurnSource; t0: number; t1: number; words?: Word[]; audio?: string; bargeIn: boolean };
export type TurnRequest = { round: number; me: MyTurnInput | null; event: InterviewEvent | null; workspaceChanged: boolean; elapsedSec?: number };

function parseWords(v: unknown): Parsed<Word[]> {
  if (!Array.isArray(v) || v.length > MAX_WORDS) return bad("words must be a list.");
  const out: Word[] = [];
  for (const w of v) {
    if (!isObject(w) || typeof w.w !== "string" || !isMs(w.s) || !isMs(w.e) || typeof w.p !== "number" || !Number.isFinite(w.p)) return bad("words are malformed.");
    out.push({ w: w.w.slice(0, 60), s: w.s, e: w.e, p: Math.min(1, Math.max(0, w.p)) });
  }
  return { ok: true, value: out };
}

function parseMe(v: unknown): Parsed<MyTurnInput | null> {
  if (v === null || v === undefined) return { ok: true, value: null };
  if (!isObject(v)) return bad("me must be an object or null.");
  if (typeof v.text !== "string") return bad("me.text must be text.");
  const text = v.text.trim();
  if (!text) return bad("me.text is empty.");
  if (text.length > MAX_TURN_CHARS) return bad(`me.text is limited to ${MAX_TURN_CHARS} characters.`, 422);
  if (!isOneOf(TURN_SOURCES, v.source)) return bad("me.source must be voice or typed.");
  if (!isMs(v.t0) || !isMs(v.t1) || v.t1 < v.t0) return bad("me.t0 and me.t1 must be times in ms with t1 not before t0.");
  const out: MyTurnInput = { text, source: v.source, t0: v.t0, t1: v.t1, bargeIn: v.bargeIn === true };
  if (v.source === "voice") {
    if (v.words !== undefined) {
      const w = parseWords(v.words);
      if (!w.ok) return w;
      out.words = w.value;
    }
    if (v.audio !== undefined) {
      if (typeof v.audio !== "string" || !/^r\d{1,3}-t\d{1,4}\.wav$/.test(v.audio)) return bad("me.audio is not a name this module wrote.");
      out.audio = v.audio;
    }
  }
  return { ok: true, value: out };
}

export function parseTurnRequest(body: unknown): Parsed<TurnRequest> {
  if (!isObject(body)) return bad("The request body must be a JSON object.");
  if (!isWhole(body.round)) return bad("round must be a whole number.");
  const me = parseMe(body.me);
  if (!me.ok) return me;
  const event = body.event ?? null;
  if (event !== null && !isOneOf(INTERVIEW_EVENTS, event)) return bad("Unknown event.");
  if (me.value === null && event === null) return bad("There is nothing to send: give a turn or an event.");
  const elapsed = parseElapsed(body);
  if (!elapsed.ok) return elapsed;
  return { ok: true, value: { round: body.round, me: me.value, event, workspaceChanged: body.workspaceChanged === true, ...(elapsed.value === undefined ? {} : { elapsedSec: elapsed.value }) } };
}

/** My turn (if any) is written to the round, the hint button is counted, and the clock is taken. */
export function recordMyTurn(loop: Loop, req: TurnRequest, now: string): Result<{ loop: Loop; nextK: number; heard: string | null }> {
  const r0 = loop.rounds.find((x) => x.i === req.round);
  if (!r0) return refuse(`There is no round ${req.round + 1} in this loop.`);
  if (loop.status !== "live" || r0.status !== "live") return refuse("The round is not live, so nothing can be said in it.");
  const ticked = reportElapsed(loop, req.round, req.elapsedSec, now);
  let round: Round = ticked.rounds.find((x) => x.i === req.round)!;
  let heard: string | null = null;
  if (req.me) {
    const last = round.turns[round.turns.length - 1];
    // Clocks of the page, the speech engine and the server are a few hundred ms apart: nudge, never lose a turn.
    const t0 = last ? Math.max(req.me.t0, req.me.bargeIn ? last.t0 : last.t1) : req.me.t0;
    const mine: Turn = {
      k: last ? last.k + 1 : 0,
      who: "me",
      t0,
      t1: Math.max(req.me.t1, t0),
      text: req.me.text,
      source: req.me.source,
      ...(req.me.words ? { words: req.me.words } : {}),
      ...(req.me.audio ? { audio: req.me.audio } : {}),
      ...(req.me.bargeIn ? { bargeIn: true } : {}),
    };
    mine.signals = turnSignals(mine, last);
    if (req.me.bargeIn && last?.who === "interviewer") heard = last.text;
    const added = appendTurn(round, mine);
    if (!added.ok) return added;
    round = added.value;
  }
  if (req.event === "hint") round = { ...round, hintsUsed: round.hintsUsed + 1 };
  return { ok: true, value: { loop: { ...ticked, rounds: ticked.rounds.map((x) => (x.i === req.round ? round : x)) }, nextK: round.turns.length, heard } };
}

// ---------------------------------------------------------------------------------------------------------
// POST /api/interview/{n}/turn/confirm

export type ConfirmRequest = { round: number; turn: number; spoken: string; t0: number; t1: number; bargeIn: boolean };

export function parseConfirm(body: unknown): Parsed<ConfirmRequest> {
  if (!isObject(body)) return bad("The request body must be a JSON object.");
  if (!isWhole(body.round) || !isWhole(body.turn)) return bad("round and turn must be whole numbers.");
  if (typeof body.spoken !== "string" || !body.spoken.trim()) return bad("spoken must be the words that were heard.");
  if (body.spoken.length > MAX_TURN_CHARS) return bad(`spoken is limited to ${MAX_TURN_CHARS} characters.`, 422);
  if (!isMs(body.t0) || !isMs(body.t1) || body.t1 < body.t0) return bad("t0 and t1 must be times in ms with t1 not before t0.");
  return { ok: true, value: { round: body.round, turn: body.turn, spoken: body.spoken.trim(), t0: body.t0, t1: body.t1, bargeIn: body.bargeIn === true } };
}

/** The interviewer's turn, with the words the candidate really heard. Confirming the same reply again changes nothing. */
export function recordInterviewerTurn(loop: Loop, c: ConfirmRequest): Result<{ loop: Loop; duplicate: boolean }> {
  const round = loop.rounds.find((x) => x.i === c.round);
  if (!round) return refuse(`There is no round ${c.round + 1} in this loop.`);
  if (loop.status !== "live" || round.status !== "live") return refuse("The round is not live, so nothing can be added to it.");
  const existing = round.turns.find((t) => t.k === c.turn);
  if (existing) return existing.who === "interviewer" ? { ok: true, value: { loop, duplicate: true } } : refuse(`Turn ${c.turn} is already taken by a turn of yours.`);
  const last = round.turns[round.turns.length - 1];
  if (c.turn !== (last ? last.k + 1 : 0)) return refuse(`Turn ${c.turn} does not follow the conversation (the next one is ${last ? last.k + 1 : 0}).`);
  const t0 = last ? Math.max(c.t0, last.t1) : c.t0;
  const turn: Turn = { k: c.turn, who: "interviewer", t0, t1: Math.max(c.t1, t0), text: c.spoken, source: "voice" };
  const added = appendTurn(round, turn);
  if (!added.ok) return added;
  return { ok: true, value: { loop: { ...loop, rounds: loop.rounds.map((x) => (x.i === c.round ? added.value : x)) }, duplicate: false } };
}

/**
 * The interviewer could not answer. Take my turn (and the hint it counted) back out, so that sending the same request
 * again does not put it in the round twice. Only if nothing came after it.
 */
export function undoMyTurn(loop: Loop, req: TurnRequest, nextK: number): Loop {
  const round = loop.rounds.find((x) => x.i === req.round);
  if (!round) return loop;
  const last = round.turns[round.turns.length - 1];
  const mine = req.me && round.turns.length === nextK && last?.who === "me" && last.text === req.me.text;
  const turns = mine ? round.turns.slice(0, -1) : round.turns;
  const hintsUsed = req.event === "hint" && round.hintsUsed > 0 ? round.hintsUsed - 1 : round.hintsUsed;
  return { ...loop, rounds: loop.rounds.map((x) => (x.i === req.round ? { ...x, turns, hintsUsed } : x)) };
}
