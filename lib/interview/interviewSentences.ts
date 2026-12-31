// Turns the interviewer's streamed reply into things that can be spoken, one finished sentence at a time.
//
// Claude answers as a stream of small text pieces. Speech wants whole sentences, as early as they are
// complete, with no markdown, no code and no control markers read out loud. SentenceSplitter does that:
//
//   const s = new SentenceSplitter();
//   for (const piece of stream) for (const ev of s.push(piece)) handle(ev);
//   for (const ev of s.end()) handle(ev);
//
// Events: { type: "sentence", text }, { type: "control", flag: "END_ROUND" } and, in English practice, { type: "word", ... }
// for a "[[WORD: word | meaning | example]]" marker (lib/english/englishWords.ts). Pure text in, events out,
// so it runs the same on the server and in tests. The result does not depend on how the stream was chopped.

import { MARK_CLOSE, MARK_OPEN, MARK_RAW_MAX, parseWordMark, type WordMark } from "../english/englishWords";

export type SentenceEvent = { type: "sentence"; text: string } | { type: "control"; flag: ControlFlag } | ({ type: "word" } & WordMark);
export type ControlFlag = "END_ROUND";

const MARKERS: Record<string, ControlFlag> = { "[[END_ROUND]]": "END_ROUND" };
const FENCE = "```";
/** A sentence longer than this is cut at a space, so a run-on never keeps the interviewer silent. */
const MAX_SENTENCE = 280;
/** Words ending in a full stop that is not the end of a sentence (lower case, no dots at the edges). */
const ABBREVIATIONS = new Set(["e.g", "i.e", "vs", "cf", "mr", "mrs", "ms", "dr", "prof", "approx", "fig"]);
/** What may follow the mark that ends a sentence and still belongs to it: closing quotes, brackets, emphasis. */
const CLOSERS = new Set(["\"", "'", ")", "]", "*", "_", "”", "’"]);

// ---------- stage 1: raw stream -> text, flush points and control markers ----------

type Piece = { t: "text"; s: string } | { t: "flush" } | { t: "control"; flag: ControlFlag } | { t: "word"; mark: WordMark };

/** Length of the longest tail of `s` that could still turn into `target` (so it has to wait for more input). */
function partialTail(s: string, target: string): number {
  for (let n = Math.min(s.length, target.length - 1); n > 0; n--) if (target.startsWith(s.slice(s.length - n))) return n;
  return 0;
}

/** Removes code fences (never spoken) and finds control markers, holding back an unfinished fence or marker. */
class Filter {
  private buf = "";
  private inFence = false;
  private inWord = false;

  push(chunk: string): Piece[] {
    this.buf += chunk;
    return this.scan(false);
  }

  end(): Piece[] {
    return this.scan(true);
  }

  private scan(final: boolean): Piece[] {
    const out: Piece[] = [];
    const text = (s: string) => {
      if (s) out.push({ t: "text", s });
    };
    for (;;) {
      if (this.inFence) {
        const close = this.buf.indexOf(FENCE);
        if (close < 0) {
          // Nothing inside a fence is kept; only a possible start of the closing fence has to wait.
          this.buf = final ? "" : this.buf.slice(this.buf.length - partialTail(this.buf, FENCE));
          return out;
        }
        this.buf = this.buf.slice(close + FENCE.length);
        this.inFence = false;
        out.push({ t: "flush" });
        continue;
      }
      if (this.inWord) {
        // Inside a word marker: nothing of it is spoken. An unfinished one is dropped, never kept waiting for ever.
        const close = this.buf.indexOf(MARK_CLOSE);
        if (close < 0) {
          if (final || this.buf.length > MARK_RAW_MAX) {
            this.buf = "";
            this.inWord = false;
          }
          return out;
        }
        const mark = parseWordMark(this.buf.slice(0, close));
        this.buf = this.buf.slice(close + MARK_CLOSE.length);
        this.inWord = false;
        if (mark) out.push({ t: "word", mark });
        continue;
      }
      // The earliest fence or marker in what is left.
      let at = this.buf.indexOf(FENCE);
      let hit: { len: number; flag?: ControlFlag; word?: boolean } = { len: FENCE.length };
      for (const [marker, flag] of Object.entries(MARKERS)) {
        const i = this.buf.indexOf(marker);
        if (i >= 0 && (at < 0 || i < at)) {
          at = i;
          hit = { len: marker.length, flag };
        }
      }
      const w = this.buf.indexOf(MARK_OPEN);
      if (w >= 0 && (at < 0 || w < at)) {
        at = w;
        hit = { len: MARK_OPEN.length, word: true };
      }
      if (at < 0) {
        let keep = 0;
        if (!final) keep = Math.max(partialTail(this.buf, FENCE), partialTail(this.buf, MARK_OPEN), ...Object.keys(MARKERS).map((m) => partialTail(this.buf, m)));
        text(this.buf.slice(0, this.buf.length - keep));
        this.buf = keep ? this.buf.slice(this.buf.length - keep) : "";
        return out;
      }
      text(this.buf.slice(0, at));
      this.buf = this.buf.slice(at + hit.len);
      if (hit.flag) out.push({ t: "control", flag: hit.flag });
      else if (hit.word) {
        out.push({ t: "flush" }); // the sentence before the marker is complete: it goes out first
        this.inWord = true;
      } else {
        out.push({ t: "flush" });
        this.inFence = true;
      }
    }
  }
}

// ---------- stage 2: text -> sentences ----------

/** Where the first finished sentence of `s` ends, or null when it is not finished yet. */
function findBoundary(s: string): { end: number; skip: number } | null {
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === "\n") return { end: i, skip: 1 };
    if (c !== "." && c !== "?" && c !== "!") continue;
    let j = i + 1;
    while (j < s.length && CLOSERS.has(s[j])) j++;
    if (c !== ".") return { end: j, skip: 0 }; // a question or exclamation mark ends the sentence at once
    if (j >= s.length) return null; // a full stop could still be a decimal point or an abbreviation: wait
    if (!/\s/.test(s[j])) continue; // 3.5, example.com, e.g.,
    if (isAbbreviation(s, i)) continue;
    return { end: j, skip: 0 };
  }
  return null;
}

/** The first spoken unit of a reply is cut at a clause break so the voice can start sooner (see findClauseBreak). */
const CLAUSE_HEAD_WORDS = 5;
const CLAUSE_TAIL_WORDS = 4;

const wordCount = (s: string) => s.split(/\s+/).filter(Boolean).length;

/**
 * Where the first sentence of a reply can be cut at a comma, semicolon or colon: right after the mark, once it
 * is certain that at least CLAUSE_HEAD_WORDS words come before it and CLAUSE_TAIL_WORDS after it. The voice
 * makes a sentence whole before anything plays, so a long opening sentence is the longest silence in the reply.
 * `s` is the first sentence so far; `finished` says it is complete (then its last word counts too).
 * Marks inside a code span or brackets are skipped. Null: no cut (yet).
 */
function findClauseBreak(s: string, finished: boolean): number | null {
  let depth = 0;
  let ticks = 0;
  for (let i = 0; i < s.length - 1; i++) {
    const c = s[i];
    if (c === "`") ticks++;
    else if (c === "(" || c === "[") depth++;
    else if ((c === ")" || c === "]") && depth > 0) depth--;
    if (",;:".indexOf(c) < 0 || !/\s/.test(s[i + 1]) || depth > 0 || ticks % 2 === 1) continue;
    if (wordCount(s.slice(0, i)) < CLAUSE_HEAD_WORDS) continue;
    const rest = s.slice(i + 1);
    const words = finished ? wordCount(rest) : (rest.match(/\S+(?=\s)/g) ?? []).length; // a word still being typed does not count
    return words >= CLAUSE_TAIL_WORDS ? i + 1 : null; // a later mark would have even fewer words after it
  }
  return null;
}

function isAbbreviation(s: string, dot: number): boolean {
  let start = dot;
  while (start > 0 && /[A-Za-z.]/.test(s[start - 1])) start--;
  return ABBREVIATIONS.has(s.slice(start, dot).toLowerCase().replace(/^\.+|\.+$/g, ""));
}

// ---------- spoken form ----------

/** `O(n log n)` -> `O of n log n` (the brackets may nest). */
function bigO(s: string): string {
  let out = "";
  let i = 0;
  while (i < s.length) {
    const m = /\b[OΘΩ]\(/.exec(s.slice(i));
    if (!m) {
      out += s.slice(i);
      break;
    }
    const open = i + m.index + 1;
    let depth = 0;
    let close = -1;
    for (let k = open; k < s.length; k++) {
      if (s[k] === "(") depth++;
      else if (s[k] === ")" && --depth === 0) {
        close = k;
        break;
      }
    }
    if (close < 0) {
      out += s.slice(i);
      break;
    }
    const inner = s.slice(open + 1, close).replace(/\s*\*\s*/g, " times ");
    out += s.slice(i, open) + " of " + bigO(inner);
    i = close + 1;
  }
  return out.replace(/ {2,}/g, " ");
}

/** Spells out what a voice would stumble on: complexity notation, symbols and Latin abbreviations. */
export function toSpeech(text: string): string {
  let s = bigO(text);
  // "E.g." at the start of a sentence stays capitalised.
  const keepCase = (to: string) => (m: string) => (/^[A-Z]/.test(m) ? to[0].toUpperCase() + to.slice(1) : to);
  s = s.replace(/\be\.g\./gi, keepCase("for example")).replace(/\bi\.e\./gi, keepCase("that is")).replace(/\bvs\./gi, keepCase("versus"));
  s = s
    .replace(/\^2\b/g, " squared")
    .replace(/\^3\b/g, " cubed")
    .replace(/\^(\w+)/g, " to the $1")
    .replace(/(\d)\s*%/g, "$1 percent")
    .replace(/\s*&\s*/g, " and ");
  return s.replace(/\s{2,}/g, " ").replace(/\s+([,.;:?!])/g, "$1").trim();
}

/** Markdown marks off, words kept. */
function stripMarkdown(piece: string): string {
  return piece
    .replace(/^\s*#{1,6}\s+/, "")
    .replace(/^\s*>\s*/, "")
    .replace(/^\s*(?:[-*+•]|\d+[.)])\s+/, "")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/`+/g, "")
    .replace(/\*+/g, "")
    .replace(/~~/g, "")
    .replace(/(^|[\s(])_{1,2}(?=\S)/g, "$1")
    .replace(/(?<=\S)_{1,2}(?=$|[\s).,!?:;])/g, "");
}

/** The spoken form of one cut piece, or null when nothing in it can be said. */
function clean(piece: string): string | null {
  const text = toSpeech(stripMarkdown(bigO(piece)));
  return /\p{L}/u.test(text) ? text : null;
}

export class SentenceSplitter {
  private filter = new Filter();
  private pending = "";
  /** Nothing has been said yet in this reply (one splitter per reply). */
  private first = true;

  push(chunk: string): SentenceEvent[] {
    return this.handle(this.filter.push(chunk), false);
  }

  /** The stream is over: whatever is left is the last sentence. */
  end(): SentenceEvent[] {
    return this.handle(this.filter.end(), true);
  }

  private handle(pieces: Piece[], final: boolean): SentenceEvent[] {
    const out: SentenceEvent[] = [];
    const say = (raw: string) => {
      const text = clean(raw);
      if (text) {
        out.push({ type: "sentence", text });
        this.first = false;
      }
    };
    const flush = () => {
      say(this.pending);
      this.pending = "";
    };
    for (const p of pieces) {
      if (p.t === "text") {
        this.pending += p.s;
        this.cut(say);
      } else if (p.t === "flush") flush();
      else if (p.t === "word") {
        flush();
        out.push({ type: "word", ...p.mark });
      } else {
        flush();
        out.push({ type: "control", flag: p.flag });
      }
    }
    if (final) flush();
    return out;
  }

  /** Emits every sentence that is finished in `pending`. */
  private cut(say: (raw: string) => void) {
    for (;;) {
      const b = findBoundary(this.pending);
      if (this.first) {
        const at = findClauseBreak(b ? this.pending.slice(0, b.end) : this.pending, b !== null);
        if (at !== null) {
          say(this.pending.slice(0, at));
          this.pending = this.pending.slice(at);
          continue;
        }
      }
      if (b && b.end <= MAX_SENTENCE) {
        say(this.pending.slice(0, b.end));
        this.pending = this.pending.slice(b.end + b.skip);
      } else if (this.pending.length > MAX_SENTENCE) {
        const space = this.pending.lastIndexOf(" ", MAX_SENTENCE);
        const at = space > 0 ? space : MAX_SENTENCE;
        say(this.pending.slice(0, at));
        this.pending = this.pending.slice(at);
      } else return;
    }
  }
}
