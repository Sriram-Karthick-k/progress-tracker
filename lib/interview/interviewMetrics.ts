// Deterministic delivery numbers from the turn list (specs/001-interview-module/data-model.md TurnSignals and
// DeliveryMetrics). Pure and client-safe. Claude never produces these; they are counted in code from the words
// and their timings. Word and turn times are milliseconds from the start of the round.

import { lexicalCounts } from "./interviewLexicon";
import { LONG_PAUSE_MS, type DeliveryMetrics, type Turn, type TurnSignals, type Word } from "./interviewTypes";

const round = (n: number, digits = 0) => {
  const f = 10 ** digits;
  return Math.round(n * f) / f;
};

/** Spoken span of a turn: first word start to last word end, else the turn span. */
function speakingMs(turn: Turn): number {
  const w = turn.words;
  if (w && w.length) return Math.max(0, w[w.length - 1].e - w[0].s);
  return Math.max(0, turn.t1 - turn.t0);
}

/** Time the first word of this turn starts (the turn start for typed turns). */
function firstWordMs(turn: Turn): number {
  return turn.words && turn.words.length ? turn.words[0].s : turn.t0;
}

// A long silence that follows "let me think" or similar is an announced pause, not a freeze.
const ANNOUNCED = /\b(let me think|give me a (?:moment|minute|second)|one (?:moment|second|minute)|need a (?:moment|minute|second)|hold on)\b/;

/** Gaps (ms) between consecutive words inside one turn, with the index of the word before each gap. */
function innerGaps(words: Word[]): { gap: number; before: number }[] {
  const out: { gap: number; before: number }[] = [];
  for (let i = 1; i < words.length; i++) out.push({ gap: Math.max(0, words[i].s - words[i - 1].e), before: i - 1 });
  return out;
}

function announced(words: Word[], before: number): boolean {
  const recent = words.slice(Math.max(0, before - 5), before + 1).map((w) => w.w.toLowerCase().replace(/[^a-z']/g, "")).join(" ");
  return ANNOUNCED.test(recent);
}

/** Lexical counters plus timing for one of my turns. `prev` is the turn just before it (usually the interviewer's). */
export function turnSignals(turn: Turn, prev?: Turn): TurnSignals {
  const c = lexicalCounts(turn.text);
  const words = turn.source === "voice" ? turn.words : undefined;
  const spoken = words && words.length ? words[words.length - 1].e - words[0].s : 0;
  const wpm = words && words.length && spoken > 0 ? round((c.wordCount / spoken) * 60_000) : 0;
  const longest = words ? innerGaps(words).reduce((m, g) => Math.max(m, g.gap), 0) : 0;
  const pauseBefore = prev ? Math.max(0, firstWordMs(turn) - prev.t1) : 0;
  return {
    fillers: c.fillers,
    hedges: c.hedges,
    selfCorrections: c.selfCorrections,
    apologies: c.apologies,
    certaintyWords: c.certaintyWords,
    wordCount: c.wordCount,
    pauseBeforeMs: pauseBefore,
    wpm,
    longestPauseMs: longest,
  };
}

function median(values: number[]): number {
  if (!values.length) return 0;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/** Nearest-rank percentile (p between 0 and 1). */
function percentile(values: number[], p: number): number {
  if (!values.length) return 0;
  const s = [...values].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.ceil(p * s.length) - 1))];
}

// Trailing-off marks and dashes that Whisper writes when a sentence is dropped.
const ABANDONED = /\.{3}|…|--|—/g;

export function deliveryMetrics(turns: Turn[]): DeliveryMetrics {
  const mine = turns.filter((t) => t.who === "me");
  const theirs = turns.filter((t) => t.who === "interviewer");

  let words = 0;
  let fillers = 0;
  let hedges = 0;
  let restarts = 0;
  let questions = 0;
  let longPauseCount = 0;
  let longPauseMs = 0;
  const wpmByTurn: number[] = [];
  const latencies: number[] = [];

  for (let idx = 0; idx < turns.length; idx++) {
    const t = turns[idx];
    if (t.who !== "me") continue;
    const c = lexicalCounts(t.text);
    words += c.wordCount;
    fillers += c.fillers;
    hedges += c.hedges;
    restarts += c.selfCorrections + (t.text.match(ABANDONED)?.length ?? 0);
    questions += (t.text.match(/\?/g) ?? []).length;

    const w = t.source === "voice" ? t.words : undefined;
    if (w && w.length) {
      const sig = turnSignals(t);
      if (sig.wpm > 0) wpmByTurn.push(sig.wpm);
      for (const g of innerGaps(w)) {
        if (g.gap >= LONG_PAUSE_MS && !announced(w, g.before)) {
          longPauseCount++;
          longPauseMs += g.gap;
        }
      }
    }

    const prev = turns[idx - 1];
    if (prev && prev.who === "interviewer" && !t.bargeIn) {
      const gap = firstWordMs(t) - prev.t1;
      if (gap >= 0) latencies.push(gap);
    }
  }

  const mineMs = mine.reduce((a, t) => a + speakingMs(t), 0);
  const theirMs = theirs.reduce((a, t) => a + Math.max(0, t.t1 - t.t0), 0);

  return {
    wpmMedian: round(median(wpmByTurn)),
    wpmP90: round(percentile(wpmByTurn, 0.9)),
    wpmByTurn,
    fillerPer100: words ? round((fillers / words) * 100, 2) : 0,
    hedgePer100: words ? round((hedges / words) * 100, 2) : 0,
    longPauseCount,
    longPauseTotalSec: round(longPauseMs / 1000, 1),
    medianResponseLatencyMs: round(median(latencies)),
    talkRatio: mineMs + theirMs ? round(mineMs / (mineMs + theirMs), 2) : 0,
    avgTurnSec: mine.length ? round(mineMs / mine.length / 1000, 1) : 0,
    restarts,
    clarifyingQuestions: questions,
    approximate: { fillers: true },
  };
}
