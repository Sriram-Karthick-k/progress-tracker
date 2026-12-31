// English practice (inside Practice): an open conversation with a partner that teaches words while it talks. Nothing here
// is scored or graded. Types and pure rules only, client-safe; the files are lib/english/englishStore.ts, the partner's prompt is
// lib/english/englishPrompts.ts and the recap written after a conversation is lib/english/englishRecap.ts.
//
// A conversation is a list of turns (the same Turn the interview rounds use) and the words the partner taught in it. A taught
// word is kept only when the partner really said it (`heardIn` against the words that were heard), once per conversation.

import { cleanMark, heardIn, sameWord, type WordMark } from "./englishWords";
import { parseConfirm, type ConfirmRequest, type Parsed, type TurnRequest } from "../interview/interviewApi";
import { wordCount } from "../interview/interviewLexicon";
import type { Result } from "../interview/interviewState";
import type { Turn } from "../interview/interviewTypes";

export const ENGLISH_SCHEMA_VERSION = 1;
export const TOPIC_MAX = 120;
/** The partner's first name, shown in the room and used in its prompt. */
export const PARTNER_NAME = "Sam";
/** A conversation this long is long enough: it is ended and a new one started (the file would only grow). */
export const TURNS_MAX = 800;
export const WORDS_PER_REPLY_MAX = 6;
export const UPGRADES_MAX = 5;
const DAY_SEC = 24 * 3600;

export type TaughtWord = WordMark & {
  /** The turn of the partner that taught it. */
  k: number;
};

/** A thing I said, and a richer way to say the same thing. Offered, never marked as wrong. */
export type Upgrade = { k: number; said: string; better: string; note: string };

export type Recap = { state: "running" | "done" | "failed"; upgrades: Upgrade[]; error?: string };

export type EnglishSession = {
  v: typeof ENGLISH_SCHEMA_VERSION;
  id: number;
  createdAt: string;
  /** Null while the conversation can still be carried on. */
  endedAt: string | null;
  /** What I asked to talk about; null when I left it to the partner. */
  topic: string | null;
  elapsedSec: number;
  turns: Turn[];
  words: TaughtWord[];
  recap: Recap | null;
};

export type EnglishSummary = {
  id: number;
  createdAt: string;
  endedAt: string | null;
  topic: string | null;
  /** Whole minutes, 0 while nothing has been said. */
  minutes: number;
  /** How many words I said, and how many the partner taught. */
  spoken: number;
  words: number;
  /** How the conversation began (the partner's first words). */
  opener: string | null;
};

const squash = (s: string) => s.replace(/\s+/g, " ").trim();
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const refuse = <T>(refusal: string): Result<T> => ({ ok: false, refusal });
const clipText = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);

// ---------------------------------------------------------------------------------------------------------
// Creating

/** POST body of a new conversation: an optional subject. Quotes and angle brackets are dropped, so it reads as plain words. */
export function parseCreate(body: unknown): Parsed<{ topic: string | null }> {
  if (body === undefined || body === null) return { ok: true, value: { topic: null } };
  if (!isObject(body)) return { ok: false, error: "The request body must be a JSON object." };
  if (body.topic === undefined || body.topic === null) return { ok: true, value: { topic: null } };
  if (typeof body.topic !== "string") return { ok: false, error: "topic must be text." };
  const topic = clipText(squash(body.topic.replace(/["“”<>`]/g, " ")), TOPIC_MAX);
  return { ok: true, value: { topic: topic || null } };
}

export function newSession(id: number, topic: string | null, now: string): EnglishSession {
  return { v: ENGLISH_SCHEMA_VERSION, id, createdAt: now, endedAt: null, topic, elapsedSec: 0, turns: [], words: [], recap: null };
}

// ---------------------------------------------------------------------------------------------------------
// The conversation

/** The page's clock, never backwards and never beyond a day. */
export function withElapsed(s: EnglishSession, sec: number | undefined): EnglishSession {
  if (sec === undefined || !Number.isFinite(sec) || sec <= s.elapsedSec) return s;
  return { ...s, elapsedSec: Math.min(Math.round(sec), DAY_SEC) };
}

/** My turn (when there is one) is written down, and the clock is taken. `heard` is what I talked over, for the partner to know. */
export function recordMine(s: EnglishSession, req: TurnRequest): Result<{ session: EnglishSession; nextK: number; heard: string | null }> {
  if (s.endedAt) return refuse("This conversation has ended. Start a new one.");
  if (req.round !== 0) return refuse("A conversation has no rounds.");
  if (s.turns.length >= TURNS_MAX) return refuse("This conversation has got very long. End it and start a new one.");
  let session = withElapsed(s, req.elapsedSec);
  let heard: string | null = null;
  if (req.me) {
    const last = session.turns[session.turns.length - 1];
    // the page, the speech engine and this server keep clocks a few hundred ms apart: nudge, never lose a turn
    const t0 = last ? Math.max(req.me.t0, req.me.bargeIn ? last.t0 : last.t1) : req.me.t0;
    const mine: Turn = {
      k: last ? last.k + 1 : 0,
      who: "me",
      t0,
      t1: Math.max(req.me.t1, t0),
      text: req.me.text,
      source: req.me.source,
      ...(req.me.bargeIn ? { bargeIn: true } : {}),
    };
    if (req.me.bargeIn && last?.who === "interviewer") heard = last.text;
    session = { ...session, turns: [...session.turns, mine] };
  }
  return { ok: true, value: { session, nextK: session.turns.length, heard } };
}

/** The partner could not answer: my turn comes back out, so sending it again does not put it in twice. */
export function undoMine(s: EnglishSession, req: TurnRequest, nextK: number): EnglishSession {
  const last = s.turns[s.turns.length - 1];
  const mine = req.me && s.turns.length === nextK && last?.who === "me" && last.text === req.me.text;
  return mine ? { ...s, turns: s.turns.slice(0, -1) } : s;
}

export type EnglishConfirm = ConfirmRequest & { words: WordMark[] };

/** What the page tells after the partner spoke: the words that were heard, and the words it showed while saying them. */
export function parseEnglishConfirm(body: unknown): Parsed<EnglishConfirm> {
  const base = parseConfirm(body);
  if (!base.ok) return base;
  const given = isObject(body) && Array.isArray(body.words) ? body.words.slice(0, WORDS_PER_REPLY_MAX) : [];
  const words: WordMark[] = [];
  for (const w of given) {
    const mark = isObject(w) ? cleanMark(w) : null;
    if (mark) words.push(mark);
  }
  return { ok: true, value: { ...base.value, words } };
}

/** The partner's turn, as far as it was heard, with the words it taught that were really said. Confirming a turn twice changes nothing. */
export function recordPartner(s: EnglishSession, c: EnglishConfirm): Result<{ session: EnglishSession; duplicate: boolean }> {
  if (s.endedAt) return refuse("This conversation has ended.");
  const existing = s.turns.find((t) => t.k === c.turn);
  if (existing) return existing.who === "interviewer" ? { ok: true, value: { session: s, duplicate: true } } : refuse(`Turn ${c.turn} is already taken by a turn of yours.`);
  const last = s.turns[s.turns.length - 1];
  if (c.turn !== (last ? last.k + 1 : 0)) return refuse(`Turn ${c.turn} does not follow the conversation (the next one is ${last ? last.k + 1 : 0}).`);
  const t0 = last ? Math.max(c.t0, last.t1) : c.t0;
  const turn: Turn = { k: c.turn, who: "interviewer", t0, t1: Math.max(c.t1, t0), text: c.spoken, source: "voice" };
  const taught: TaughtWord[] = [];
  for (const w of c.words) {
    if (!heardIn(w.word, c.spoken)) continue;
    if ([...s.words, ...taught].some((x) => sameWord(x.word, w.word))) continue;
    taught.push({ ...w, k: c.turn });
  }
  return { ok: true, value: { session: { ...s, turns: [...s.turns, turn], words: [...s.words, ...taught] }, duplicate: false } };
}

/** The conversation is over. Its clock is taken one last time. */
export function endSession(s: EnglishSession, now: string, elapsedSec?: number): EnglishSession {
  const timed = withElapsed(s, elapsedSec);
  return timed.endedAt ? timed : { ...timed, endedAt: now };
}

// ---------------------------------------------------------------------------------------------------------
// Reading

export const myTurns = (s: EnglishSession) => s.turns.filter((t) => t.who === "me");

export function summarize(s: EnglishSession): EnglishSummary {
  const opener = s.turns.find((t) => t.who === "interviewer")?.text ?? null;
  return {
    id: s.id,
    createdAt: s.createdAt,
    endedAt: s.endedAt,
    topic: s.topic,
    minutes: s.turns.length ? Math.max(1, Math.round(s.elapsedSec / 60)) : 0,
    spoken: myTurns(s).reduce((n, t) => n + wordCount(t.text), 0),
    words: s.words.length,
    opener: opener ? clipText(squash(opener), 110) : null,
  };
}

/** A word I was taught, and where. */
export type KnownWord = WordMark & { session: number; at: string };

/** Every word of every conversation, newest conversation first and each word once (the first time it was taught is kept). */
export function knownWords(sessions: EnglishSession[]): KnownWord[] {
  const out: KnownWord[] = [];
  const oldestFirst = [...sessions].sort((a, b) => a.id - b.id);
  for (const s of oldestFirst) {
    for (const w of s.words) {
      if (out.some((x) => sameWord(x.word, w.word))) continue;
      out.push({ word: w.word, meaning: w.meaning, example: w.example, session: s.id, at: s.createdAt });
    }
  }
  return out.reverse();
}

/** How the latest conversations began, newest first: the partner is told, so the next one starts differently. */
export function openersOf(sessions: EnglishSession[], limit = 6): string[] {
  return [...sessions]
    .sort((a, b) => b.id - a.id)
    .map((s) => summarize(s).opener)
    .filter((o): o is string => !!o)
    .slice(0, limit);
}
