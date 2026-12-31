// Server-only: the spoken partner of one English conversation, kept between requests like the interviewer of a round
// (lib/interview/interviewBrain.ts). Its prompt is made again each time its process is (re)started, so a rebuilt partner knows every
// word taught so far and does not teach them twice.

import { knownWords, openersOf } from "./english";
import { systemPrompt, KNOWN_IN_PROMPT } from "./englishPrompts";
import { englishStore, type EnglishStore } from "./englishStore";
import { brainFor, closeBrain, createBrainWith, type InterviewBrain } from "../interview/interviewBrain";

const MINUTES = 180; // how long one conversation's process may live (the idle timeout of the brains closes it sooner)

const keyOf = (id: number) => `english-${id}`;

export function partnerPrompt(store: Pick<EnglishStore, "list">, id: number): string {
  const all = store.list();
  const mine = all.find((s) => s.id === id);
  return systemPrompt({
    known: knownWords(all).map((w) => w.word).slice(0, KNOWN_IN_PROMPT),
    topic: mine?.topic ?? null,
    openers: openersOf(all.filter((s) => s.id !== id)),
  });
}

export function partnerBrain(id: number): InterviewBrain {
  return brainFor(keyOf(id), () => createBrainWith({ systemPrompt: () => partnerPrompt(englishStore, id), minutes: MINUTES }));
}

export const closePartner = (id: number) => closeBrain(keyOf(id));
