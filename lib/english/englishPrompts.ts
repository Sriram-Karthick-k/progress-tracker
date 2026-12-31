// What the English conversation partner is told (server-only; used by app/api/practice/english). It is the same kind of
// long-lived spoken Claude as the interviewer (lib/interview/interviewBrain.ts), with a different job: talk, and teach words.
// The words themselves are in content/prompts/english/ (partner.md, turn.md, lines.md); this module fills them in.
//
// The point of the prompt, from what I asked for: it is not an interview and nothing is judged; the partner says more new
// words than I do, explains each one in a few plain words as it says it, and hands me the word when I cannot find it. Each
// word it teaches is also written as a marker (lib/english/englishWords.ts) so the room can show the word beside the conversation.

import { inert, type InterviewEvent } from "../interview/interviewPrompts";
import { loadLabels, renderPrompt } from "../claude/promptFile";
import { fillPrompt } from "../claude/promptTemplate";
import { PARTNER_NAME, TOPIC_MAX } from "./english";
import type { TurnSource } from "../interview/interviewTypes";

/** At most this many already-known words go into the prompt (the newest). */
export const KNOWN_IN_PROMPT = 80;

export type EnglishPromptInput = {
  name?: string;
  /** Words taught in earlier conversations and in this one so far. */
  known: string[];
  /** What I asked to talk about, if anything. */
  topic: string | null;
  /** How earlier conversations began. */
  openers: string[];
};

const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();
const plain = (s: string, max: number) => oneLine(s.replace(/["“”<>`[\]]/g, " ")).slice(0, max);

export function systemPrompt(input: EnglishPromptInput): string {
  return renderPrompt("english/partner", {
    name: input.name ?? PARTNER_NAME,
    topic: input.topic ? plain(input.topic, TOPIC_MAX) : "",
    openers: input.openers
      .map((o) => plain(o, 110))
      .filter(Boolean)
      .map((o) => `- ${o}`)
      .join("\n"),
    known: input.known.map((w) => plain(w, 48)).filter(Boolean).slice(0, KNOWN_IN_PROMPT).join(", "),
  });
}

export type EnglishTurnInput = {
  me: { text: string; source: TurnSource; bargeIn: boolean } | null;
  event: InterviewEvent | null;
  elapsedSec: number;
  /** After a barge-in: the words of the last reply that I actually heard. */
  heard: string | null;
};

const minutes = (sec: number) => {
  const n = Math.max(0, Math.floor(sec / 60));
  const L = loadLabels("english/lines");
  return fillPrompt(n === 1 ? L.oneMinute : L.manyMinutes, { n });
};

/** The user message for one turn. */
export function turnMessage(t: EnglishTurnInput): string {
  return renderPrompt("english/turn", {
    elapsed: minutes(t.elapsedSec),
    event: t.event ?? "",
    heard: t.heard ? inert(t.heard) : "",
    source: t.me ? t.me.source : "",
    speech: t.me ? inert(t.me.text) : "",
  });
}
