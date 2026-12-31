// Turns the analysed rounds of a loop into its report (specs/001-interview-module/data-model.md LoopReport and research.md
// R7): the weighted overall score, the verdict, the delivery numbers of the whole loop, the emotion distribution and
// timeline, and exactly three next actions. Pure and client-safe; the Claude calls live in lib/interview/interviewAnalyze.ts and
// only hand their already-validated answers to this file.

import { deliveryMetrics } from "./interviewMetrics";
import {
  ACTIONS_COUNT,
  DEFAULT_WEIGHTS,
  OVERALL_MAX,
  WPM_BAND,
  clamp,
  verdictFor,
  type AffectLabel,
  type AffectSample,
  type LoopDelivery,
  type LoopReport,
  type Round,
  type RoundType,
  type TimelinePoint,
} from "./interviewTypes";
import type { LoopSummaryOutput } from "./interviewValidate";

const TYPE_ORDER: RoundType[] = ["dsa", "lld", "hld", "final"];

export const NO_SUMMARY = "The written summary could not be written this time. The scores and delivery numbers below are complete; use Re-analyse to try the summary again.";

export const FALLBACK_ACTIONS = [
  "Do another round of the same type this week and keep the clock.",
  "Say your plan out loud before you start writing anything.",
  "End every answer with its cost or its trade-off.",
];

/** A round that counts toward the overall score: it was taken and it has a score. */
const counted = (r: Round) => r.status !== "skipped" && r.score !== null;

/**
 * Default weights restricted to the round types taken, scaled to add up to 100 exactly (largest remainder). Two rounds
 * of the same type share their type's weight.
 */
export function normalisedWeights(types: RoundType[]): Partial<Record<RoundType, number>> {
  const present = TYPE_ORDER.filter((t) => types.includes(t));
  const total = present.reduce((a, t) => a + DEFAULT_WEIGHTS[t], 0);
  if (!total) return {};
  const exact = present.map((t) => (DEFAULT_WEIGHTS[t] / total) * 100);
  const floors = exact.map(Math.floor);
  let left = 100 - floors.reduce((a, b) => a + b, 0);
  const order = exact.map((x, i) => ({ i, rem: x - floors[i] })).sort((a, b) => b.rem - a.rem || a.i - b.i);
  for (const { i } of order) {
    if (left <= 0) break;
    floors[i]++;
    left--;
  }
  return Object.fromEntries(present.map((t, i) => [t, floors[i]])) as Partial<Record<RoundType, number>>;
}

/** The weighted score of the rounds taken, a whole number from 0 to 100. Rounds of one type are averaged first. */
export function overallScore(rounds: Round[]): number {
  const taken = rounds.filter(counted);
  if (!taken.length) return 0;
  const weights = normalisedWeights(taken.map((r) => r.type));
  let sum = 0;
  for (const type of TYPE_ORDER) {
    const w = weights[type];
    if (!w) continue;
    const scores = taken.filter((r) => r.type === type).map((r) => clamp(r.score!.overall, 0, OVERALL_MAX));
    sum += (w * scores.reduce((a, b) => a + b, 0)) / scores.length;
  }
  return clamp(Math.round(sum / 100), 0, OVERALL_MAX);
}

/** My correction when there is one, else the label the analysis gave. */
export const effectiveLabel = (s: Pick<AffectSample, "label" | "override">): AffectLabel => s.override ?? s.label;

/** How many of my turns felt each way (corrections applied), and one point per tagged turn in the order they happened. */
export function emotionSummary(rounds: Round[]): { distribution: Partial<Record<AffectLabel, number>>; timeline: TimelinePoint[] } {
  const distribution: Partial<Record<AffectLabel, number>> = {};
  const timeline: TimelinePoint[] = [];
  for (const r of [...rounds].sort((a, b) => a.i - b.i)) {
    for (const s of [...r.affect].sort((a, b) => a.k - b.k)) {
      const label = effectiveLabel(s);
      distribution[label] = (distribution[label] ?? 0) + 1;
      timeline.push({ round: r.i, k: s.k, label, valence: s.valence, arousal: s.arousal });
    }
  }
  return { distribution, timeline };
}

const one = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** Plain sentences about what the numbers mean, at most four, most useful first. */
export function deliveryNotes(d: Omit<LoopDelivery, "notes">): string[] {
  const notes: string[] = [];
  if (d.wpmMedian > 0) {
    if (d.wpmMedian > WPM_BAND.max) notes.push(`You spoke at about ${d.wpmMedian} words a minute, which is fast. Slow down at the key points so the interviewer can follow.`);
    else if (d.wpmMedian < WPM_BAND.min) notes.push(`You spoke at about ${d.wpmMedian} words a minute, which is slow. Aim for ${WPM_BAND.min} to ${WPM_BAND.max} and keep thinking out loud.`);
    else notes.push(`You spoke at about ${d.wpmMedian} words a minute, a comfortable pace (the healthy band is ${WPM_BAND.min} to ${WPM_BAND.max}).`);
  }
  if (d.fillerPer100 >= 4) notes.push(`About ${d.fillerPer100} filler words per 100 words ("um", "uh"). This is approximate: the speech engine drops some of them. A short pause reads better than a filler.`);
  if (d.hedgePer100 >= 5) notes.push(`${d.hedgePer100} hedges per 100 words ("I think", "maybe", "sort of"). Say what you would do, then name what you are unsure about.`);
  if (d.longPauseCount > 0) notes.push(`${one(d.longPauseCount, "long pause")} of six seconds or more without saying you were thinking. Say "let me think about this" so the silence is not a surprise.`);
  if (d.medianResponseLatencyMs >= 4000) notes.push(`You took about ${Math.round(d.medianResponseLatencyMs / 1000)} seconds to start answering. Starting with a restatement of the question buys time.`);
  return notes.slice(0, 4);
}

/** Delivery numbers of the whole loop: every round's turns counted together, so a long round weighs more than a short one. */
export function loopDelivery(rounds: Round[]): LoopDelivery {
  const turns = [...rounds].sort((a, b) => a.i - b.i).flatMap((r) => r.turns);
  const m = deliveryMetrics(turns);
  const d = {
    wpmMedian: m.wpmMedian,
    fillerPer100: m.fillerPer100,
    hedgePer100: m.hedgePer100,
    longPauseCount: m.longPauseCount,
    medianResponseLatencyMs: m.medianResponseLatencyMs,
    talkRatio: m.talkRatio,
  };
  return { ...d, notes: deliveryNotes(d) };
}

/** Three actions: the loop summary's first, then what the rounds suggested, then fixed ones. Repeats are dropped. */
function pickActions(fromSummary: string[] | undefined, rounds: Round[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const add = (a: string) => {
    const key = a.trim().toLowerCase();
    if (!key || seen.has(key)) return;
    seen.add(key);
    out.push(a.trim());
  };
  (fromSummary ?? []).forEach(add);
  for (const r of rounds) (r.score?.actions ?? []).forEach(add);
  FALLBACK_ACTIONS.forEach(add);
  return out.slice(0, ACTIONS_COUNT);
}

export function buildLoopReport(input: { rounds: Round[]; summary: LoopSummaryOutput | null; model: string; now: string }): LoopReport {
  const rounds = [...input.rounds].sort((a, b) => a.i - b.i);
  const taken = rounds.filter(counted);
  const overall = overallScore(rounds);
  const { distribution, timeline } = emotionSummary(rounds);
  return {
    overall,
    verdict: verdictFor(overall),
    weights: normalisedWeights(taken.map((r) => r.type)),
    summary: input.summary?.summary ?? NO_SUMMARY,
    delivery: loopDelivery(rounds),
    emotion: { distribution, timeline, moments: (input.summary?.moments ?? []).slice(0, 6), notes: (input.summary?.emotionNotes ?? []).slice(0, 4) },
    actions: pickActions(input.summary?.actions, rounds),
    generatedAt: input.now,
    model: input.model,
  };
}
