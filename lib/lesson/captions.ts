// Captions are shown a few words at a time, like a video's, not as one block of the whole line. This cuts the words of a
// step into pages of at most two short lines, at the end of a sentence where there is one, else at a comma, else where it fits.
// Pure.

export type CaptionPage = { first: number; last: number }; // inclusive indexes into the step's words

const SENTENCE_END = /[.!?]["')]*$/;
const COMMA_END = /[,;:]$/;

export function pageWords(words: string[], opts: { maxWords?: number; maxChars?: number } = {}): CaptionPage[] {
  const maxWords = opts.maxWords ?? 11;
  const maxChars = opts.maxChars ?? 64;
  const pages: CaptionPage[] = [];
  let first = 0;
  while (first < words.length) {
    let chars = 0;
    let last = first;
    let comma = -1;
    for (let i = first; i < words.length; i++) {
      const next = chars + (i > first ? 1 : 0) + words[i].length;
      if (i > first && (next > maxChars || i - first >= maxWords)) break;
      chars = next;
      last = i;
      if (COMMA_END.test(words[i]) && i - first >= 2) comma = i;
      if (SENTENCE_END.test(words[i]) && i - first >= 2) break; // a sentence is a natural page
    }
    // the page ran out of room in the middle of a sentence: end it at the last comma if that is not too early
    const stoppedEarly = last < words.length - 1 && !SENTENCE_END.test(words[last]);
    if (stoppedEarly && comma >= first + Math.floor((last - first) / 2)) last = comma;
    pages.push({ first, last });
    first = last + 1;
  }
  // a last page of one or two words is joined to the one before when it fits
  const tail = pages[pages.length - 1];
  const before = pages[pages.length - 2];
  if (tail && before && tail.last - tail.first < 2 && !SENTENCE_END.test(words[before.last]) && tail.last - before.first < maxWords + 3) {
    before.last = tail.last;
    pages.pop();
  }
  return pages;
}
