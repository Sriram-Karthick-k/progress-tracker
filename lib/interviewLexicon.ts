import type { AffectLabel } from "./interviewTypes";

// Word and phrase lists and counters for what I said in a turn (fillers, hedges, certainty words, apologies,
// self-corrections). Pure and client-safe. Counting is on whole words, so "umbrella" never counts as "um".
// Whisper drops some fillers, so every filler number built on this is shown as approximate in the report.

export type LexicalCounts = {
  fillers: number;
  hedges: number;
  selfCorrections: number;
  apologies: number;
  certaintyWords: number;
  wordCount: number;
};

/** Lowercase words; apostrophes (straight or curly) and hyphens inside a word stay in it ("i'm", "uh-huh"). */
export function tokenize(text: string): string[] {
  return (text.toLowerCase().replace(/[‘’ʼ]/g, "'").match(/[a-z0-9']+(?:-[a-z0-9']+)*/g) ?? []).map((t) => t.replace(/^'+|'+$/g, "")).filter(Boolean);
}

export function wordCount(text: string): number {
  return tokenize(text).length;
}

const phrases = (list: string[]) => list.map((p) => p.split(" "));

// Vocalised hesitations plus "you know". "like" and "basically" are left out on purpose: they are often real words.
const FILLERS = phrases(["um", "umm", "uh", "uhh", "uhm", "er", "erm", "hmm", "hm", "mm", "mmm", "you know"]);

const HEDGES = phrases([
  "i think", "i guess", "i suppose", "i believe", "i feel like", "maybe", "perhaps", "probably", "possibly", "might",
  "not sure", "not certain", "not positive", "sort of", "kind of", "somewhat", "something like", "if i remember",
  "if i'm not mistaken", "i could be wrong",
]);

const CERTAINTY = phrases([
  "definitely", "certainly", "obviously", "clearly", "absolutely", "undoubtedly", "for sure", "of course",
  "without a doubt", "i'm sure", "i am sure", "i know that", "i'm certain", "i am certain", "no doubt",
]);

const APOLOGIES = phrases(["sorry", "apologies", "apologize", "apologise", "my bad", "excuse me", "pardon me"]);

// Restarts and rephrasing. "sorry" is left out here: it is counted as an apology, not twice.
const SELF_CORRECTIONS = phrases([
  "let me redo", "let me rephrase", "let me start over", "let me correct", "let me restate", "let me try again",
  "scratch that", "no wait", "wait no", "i mean", "or rather", "actually no", "correction", "strike that", "no no",
]);

/** Count non-overlapping occurrences of the phrases in the tokens; at each position the longest phrase wins. */
function countPhrases(tokens: string[], list: string[][]): number {
  const byFirst = new Map<string, string[][]>();
  for (const p of list) {
    const arr = byFirst.get(p[0]) ?? [];
    arr.push(p);
    byFirst.set(p[0], arr);
  }
  for (const arr of byFirst.values()) arr.sort((a, b) => b.length - a.length);
  let count = 0;
  for (let i = 0; i < tokens.length; ) {
    const candidates = byFirst.get(tokens[i]);
    const hit = candidates?.find((p) => p.every((w, j) => tokens[i + j] === w));
    if (hit) {
      count++;
      i += hit.length;
    } else i++;
  }
  return count;
}

export const countFillers = (text: string) => countPhrases(tokenize(text), FILLERS);
export const countHedges = (text: string) => countPhrases(tokenize(text), HEDGES);
export const countCertainty = (text: string) => countPhrases(tokenize(text), CERTAINTY);
export const countApologies = (text: string) => countPhrases(tokenize(text), APOLOGIES);
export const countSelfCorrections = (text: string) => countPhrases(tokenize(text), SELF_CORRECTIONS);

/** All counters for one turn, tokenising once. */
export function lexicalCounts(text: string): LexicalCounts {
  const tokens = tokenize(text);
  return {
    fillers: countPhrases(tokens, FILLERS),
    hedges: countPhrases(tokens, HEDGES),
    selfCorrections: countPhrases(tokens, SELF_CORRECTIONS),
    apologies: countPhrases(tokens, APOLOGIES),
    certaintyWords: countPhrases(tokens, CERTAINTY),
    wordCount: tokens.length,
  };
}

// ---------------------------------------------------------------------------------------------------------
// Marking the same words in the transcript view

export type MarkedPart = { text: string; kind: "filler" | "hedge" | null };

/**
 * The turn cut into plain parts and the fillers and hedges in it, in order, losing no character. It finds the same
 * phrases the counters count (longest first), so what the report highlights is what it counted.
 */
export function markSpans(text: string): MarkedPart[] {
  const words = [...text.matchAll(/[A-Za-z0-9'‘’ʼ]+(?:-[A-Za-z0-9'‘’ʼ]+)*/g)]
    .map((m) => ({ token: m[0].toLowerCase().replace(/[‘’ʼ]/g, "'").replace(/^'+|'+$/g, ""), start: m.index ?? 0, end: (m.index ?? 0) + m[0].length }))
    .filter((w) => w.token);
  const kinds: [string[][], "filler" | "hedge"][] = [[FILLERS, "filler"], [HEDGES, "hedge"]];
  const all = kinds.flatMap(([list, kind]) => list.map((p) => ({ p, kind }))).sort((a, b) => b.p.length - a.p.length);

  const spans: { start: number; end: number; kind: "filler" | "hedge" }[] = [];
  for (let i = 0; i < words.length; ) {
    const hit = all.find(({ p }) => p.every((w, j) => words[i + j]?.token === w));
    if (hit) {
      spans.push({ start: words[i].start, end: words[i + hit.p.length - 1].end, kind: hit.kind });
      i += hit.p.length;
    } else i++;
  }

  const parts: MarkedPart[] = [];
  let at = 0;
  for (const s of spans) {
    if (s.start > at) parts.push({ text: text.slice(at, s.start), kind: null });
    parts.push({ text: text.slice(s.start, s.end), kind: s.kind });
    at = s.end;
  }
  if (at < text.length) parts.push({ text: text.slice(at), kind: null });
  return parts;
}

// ---------------------------------------------------------------------------------------------------------
// The live chip

/**
 * A cautious one-word guess at how the words so far sounded, for the optional live chip (Settings: reveal emotions "live").
 * It reads only the words and, when known, the pace. The report's estimate is made later with far more to go on.
 * Returns null when there are too few words to say anything.
 */
export function liveMood(text: string, opts: { wpm?: number } = {}): AffectLabel | null {
  const c = lexicalCounts(text);
  if (c.wordCount < 5) return null;
  const wpm = opts.wpm ?? 0;
  const hesitant = (c.fillers + c.hedges) / c.wordCount;
  const questions = (text.match(/\?/g) ?? []).length;
  if (wpm >= 170 && c.fillers >= 2) return "anxious";
  if (c.apologies > 0 || c.selfCorrections >= 2 || hesitant >= 0.15) return "uncertain";
  if (questions >= 1) return "curious";
  if (c.certaintyWords >= 1 && c.hedges === 0) return "confident";
  if (wpm > 0 && wpm < 90 && c.fillers === 0) return "flat";
  return "steady";
}
