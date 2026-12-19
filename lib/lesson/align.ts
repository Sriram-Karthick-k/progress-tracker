// When each word of a spoken line is said, for the highlighted captions. Pure.
//
// Best: the speech model listens to the clip (word start and end times) and those are matched to the words of the script;
// words it missed or heard differently ("49" said as "forty nine") get a time between their matched neighbours.
// Without that (the model is not running): the words share the time the voice is actually speaking, by length, with a
// pause after commas and full stops. Splitting a line evenly over its time drifts visibly; this stays within a word or two.

export type WordTime = { text: string; t0: number; t1: number }; // seconds from the start of the clip
export type Heard = { w: string; s: number; e: number }; // one word as the speech model heard it, in milliseconds
export type Voiced = { start: number; end: number }; // the part of the clip that is not silence, in seconds

export const splitWords = (say: string): string[] => say.trim().split(/\s+/).filter(Boolean);

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Weight of a word for sharing time: its letters, plus a pause after punctuation. */
function weights(words: string[]): { word: number; pause: number }[] {
  return words.map((w) => {
    const letters = Math.max(1, norm(w).length);
    const pause = /[.!?]["')]*$/.test(w) ? 7 : /[;:]$/.test(w) ? 5 : /,$/.test(w) ? 4 : 0;
    return { word: letters + 1.5, pause };
  });
}

/** Share `[from, to]` over words by weight. */
function share(words: string[], from: number, to: number): WordTime[] {
  if (words.length === 0) return [];
  const w = weights(words);
  const total = w.reduce((s, x) => s + x.word + x.pause, 0) - w[w.length - 1].pause; // no pause after the last word
  const unit = Math.max(0, to - from) / Math.max(total, 1);
  let at = from;
  return words.map((text, i) => {
    const t0 = at;
    const t1 = t0 + w[i].word * unit;
    at = t1 + (i < words.length - 1 ? w[i].pause * unit : 0);
    return { text, t0, t1 };
  });
}

export function estimateWords(say: string, durationSec: number, voiced?: Voiced): WordTime[] {
  const words = splitWords(say);
  const start = Math.max(0, voiced?.start ?? Math.min(0.06, durationSec * 0.05));
  const end = Math.min(durationSec, voiced?.end ?? durationSec - Math.min(0.06, durationSec * 0.05));
  return share(words, start, Math.max(end, start + 0.01));
}

const eq = (a: string, b: string) => {
  const x = norm(a);
  const y = norm(b);
  if (!x || !y) return false;
  if (x === y) return true;
  return x.length >= 4 && y.length >= 4 && editDistance(x, y) <= 1;
};

function editDistance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}

/** Script words matched to heard words in order (longest common subsequence): script index -> heard index. */
function match(script: string[], heard: Heard[]): Map<number, number> {
  const n = script.length;
  const m = heard.length;
  const L = Array.from({ length: n + 1 }, () => Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = eq(script[i], heard[j].w) ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const out = new Map<number, number>();
  for (let i = 0, j = 0; i < n && j < m; ) {
    if (eq(script[i], heard[j].w)) out.set(i++, j++);
    else if (L[i + 1][j] >= L[i][j + 1]) i++;
    else j++;
  }
  return out;
}

/** Word times for `say`, anchored to what the speech model heard. Falls back to the estimate when too little matched. */
export function alignWords(say: string, heard: Heard[], durationSec: number, voiced?: Voiced): WordTime[] {
  const script = splitWords(say);
  const pairs = match(script, heard);
  if (script.length === 0 || pairs.size < Math.max(2, script.length * 0.45)) return estimateWords(say, durationSec, voiced);

  const lo = Math.max(0, voiced?.start ?? 0.03);
  const hi = Math.min(durationSec, voiced?.end ?? durationSec - 0.03);
  const out: WordTime[] = new Array(script.length);
  for (const [i, j] of pairs) out[i] = { text: script[i], t0: heard[j].s / 1000, t1: heard[j].e / 1000 };

  // runs of words nobody matched share the gap between their matched neighbours
  for (let i = 0; i < script.length; ) {
    if (out[i]) {
      i++;
      continue;
    }
    let k = i;
    while (k < script.length && !out[k]) k++;
    const from = i > 0 ? out[i - 1].t1 : lo;
    const to = k < script.length ? out[k].t0 : hi;
    share(script.slice(i, k), from, Math.max(to, from + 0.04 * (k - i))).forEach((w, x) => (out[i + x] = w));
    i = k;
  }

  // in order, no word starting before the one before it, none shorter than a blink or past the end
  let prev = lo;
  for (const w of out) {
    w.t0 = Math.min(Math.max(w.t0, prev), durationSec);
    w.t1 = Math.min(Math.max(w.t1, w.t0 + 0.04), durationSec);
    prev = w.t0;
  }
  return out;
}
