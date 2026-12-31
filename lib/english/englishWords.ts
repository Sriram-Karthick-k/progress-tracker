// The words an English-practice partner teaches. In its reply, right after the sentence that says a new word, the partner
// writes a marker, `[[WORD: word | what it means | a short example]]`. The marker is never spoken: lib/interview/interviewSentences.ts
// cuts it out of the speech and hands it on, the room shows it beside the conversation, and what was really heard is what
// gets kept (`heardIn`). Pure and client-safe.

export type WordMark = { word: string; meaning: string; example: string };

export const MARK_OPEN = "[[WORD:";
export const MARK_CLOSE = "]]";
/** A marker longer than this is thrown away, so a missing "]]" can never swallow the rest of a reply. */
export const MARK_RAW_MAX = 600;
export const WORD_MAX = 48;
export const MEANING_MAX = 200;
export const EXAMPLE_MAX = 220;

const squash = (s: string) => s.replace(/\s+/g, " ").trim();

function cut(s: string, max: number): string {
  const t = squash(s);
  return t.length <= max ? t : `${t.slice(0, max - 1).trimEnd()}…`;
}

/** A word or phrase and what it means, checked: null when there is no word, it is too long to be a word, or it has no meaning. */
export function cleanMark(v: { word?: unknown; meaning?: unknown; example?: unknown }): WordMark | null {
  const word = typeof v.word === "string" ? squash(v.word).replace(/^["'“‘]+|["'”’.,;:!?]+$/g, "") : "";
  const meaning = typeof v.meaning === "string" ? cut(v.meaning, MEANING_MAX) : "";
  if (!word || word.length > WORD_MAX || !/\p{L}/u.test(word) || /[<>[\]{}]/.test(word) || !meaning) return null;
  return { word, meaning, example: typeof v.example === "string" ? cut(v.example, EXAMPLE_MAX) : "" };
}

/** The inside of one marker, "word | meaning | example". */
export function parseWordMark(raw: string): WordMark | null {
  const [word = "", meaning = "", ...rest] = raw.split("|");
  return cleanMark({ word, meaning, example: rest.join("|") });
}

const tokens = (s: string) => s.toLowerCase().replace(/[‘’ʼ]/g, "'").match(/[\p{L}']+/gu) ?? [];

/**
 * Whether the partner really said this word, so a word it only wrote down is not counted as taught. Endings may differ
 * ("exhausted" for "exhausting"): each longer word of the phrase needs a word in the speech that starts the same way.
 */
export function heardIn(word: string, spoken: string): boolean {
  const all = tokens(word);
  if (!all.length) return false;
  const need = all.filter((t) => t.length >= 3);
  const said = tokens(spoken);
  if (!need.length) return squash(spoken).toLowerCase().includes(squash(word).toLowerCase());
  return need.every((t) => {
    const stem = t.slice(0, Math.min(t.length, 5));
    return said.some((s) => s.startsWith(stem));
  });
}

/** The same word, whatever its case or spacing. */
export const sameWord = (a: string, b: string) => squash(a).toLowerCase() === squash(b).toLowerCase();
