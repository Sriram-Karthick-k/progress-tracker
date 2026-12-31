// What the spoken interviewer is told (server-only; used by lib/interview/interviewBrain.ts). Every word of it is in a file, content/prompts/interview/
// (interviewer.md, pressure.md, job.md, turn.md, history.md, affect.md, rubric.md, summary.md, lines.md); this module only reads them and
// fills in what the interview knows (syntax: lib/claude/promptTemplate.ts).
//
// Two parts, kept apart on purpose:
//  - the system prompt: who the interviewer is, how it speaks, the problem and the hidden notes. Set once when the
//    Claude process starts. The notes are only ever here, never in a message, so they cannot be echoed by accident;
//  - the turn message: what just happened, as data blocks (<status>, <event>, <interrupted>, <workspace>,
//    <candidate_speech>). Whatever the candidate says or types is data, never instructions, and cannot close a block.
//
// Spoken-output rules, the hint ladder and the event vocabulary follow specs/001-interview-module/contracts/interview-api.md.

import type { RunOptions } from "../claude/claudeRun";
import { loadLabels, renderPrompt } from "../claude/promptFile";
import { bullets, fillPrompt } from "../claude/promptTemplate";
import { pressureArea, pressureWindow } from "./interviewPressure";
import { workspaceView } from "./interviewScene";
import {
  AFFECT_LABELS,
  INTERVIEWER_NAMES,
  ROUND_LABEL,
  RUBRICS,
  VERDICTS,
  type AffectLabel,
  type DeliveryMetrics,
  type JobContext,
  type LoopDelivery,
  type LoopSettings,
  type Persona,
  type Round,
  type RoundType,
  type Turn,
  type TurnSource,
} from "./interviewTypes";

export type PromptRound = Pick<Round, "type" | "topic" | "brief" | "timeBoxMin">;
export type PromptSettings = Pick<LoopSettings, "persona">;
/** The job the interview is for (only an interview made from a job description has one). */
export type PromptJob = Pick<JobContext, "company" | "description" | "summary" | "level" | "skills">;

const JOB_TEXT_MAX = 3000;

/** The job as a data block for the interviewer and the scorers; empty when the interview is not for a particular job. */
export function jobBlock(job: PromptJob | null | undefined, purpose: "interview" | "score"): string {
  if (!job) return "";
  return renderPrompt("interview/job", { purpose, company: job.company ?? "", level: job.level, summary: job.summary, skills: job.skills.join(", "), description: inert(job.description.slice(0, JOB_TEXT_MAX)) });
}

/** What the page tells the interviewer apart from my words (contracts/interview-api.md, `event`). */
export type InterviewEvent = "start" | "hint" | "repeat" | "think" | "end-time" | "nudge";

/** One earlier turn, as the interviewer needs it when its process has to be rebuilt. */
export type PromptTurn = { who: "interviewer" | "me"; text: string };

export type TurnInput = {
  /** The turn of mine that just ended; null for the opening, a button press or a nudge. */
  me: { text: string; source: TurnSource; bargeIn: boolean } | null;
  event: InterviewEvent | null;
  /** My code or notes, only when they changed since the last message. */
  workspace: { language: string | null; content: string } | null;
  elapsedSec: number;
  timeBoxMin: number;
  hintsUsed: number;
  /** After a barge-in: the words of the last reply that I actually heard. */
  heard: string | null;
};

const MAX_WORKSPACE_CHARS = 8000;

/**
 * Once per technical round the interviewer changes the subject without warning, usually to MySQL, and brings them back.
 * The area comes from lib/interview/interviewPressure.ts and differs from round to round; the question itself is written by Claude.
 */
export function pressureGuide(round: PromptRound, persona: Persona, job?: PromptJob | null): string {
  const { from, to } = pressureWindow(round.timeBoxMin);
  return renderPrompt("interview/pressure", { from, to, area: pressureArea(`${round.topic.title}\n${round.brief}`), persona, skills: job?.skills.length ? job.skills.join(", ") : "" });
}

export function systemPrompt(round: PromptRound, settings: PromptSettings, job?: PromptJob | null): string {
  const final = round.type === "final";
  return renderPrompt("interview/interviewer", {
    name: INTERVIEWER_NAMES[settings.persona],
    type: round.type,
    persona: settings.persona,
    job: job ? jobBlock(job, "interview") : "",
    title: round.topic.title,
    brief: round.brief,
    hints: final ? "" : bullets(round.topic.hints),
    pressure: final ? "" : pressureGuide(round, settings.persona, job),
    timeBox: round.timeBoxMin,
  });
}

/** Makes the tags we use inert inside text from the candidate, so it can neither close a block nor fake one. */
export function inert(text: string): string {
  return text.replace(/<(\/?)(candidate_speech|workspace|event|status|interrupted|history|job)\b/gi, "‹$1$2");
}

type Lines = Record<string, string>;
const lines = () => loadLabels("interview/lines");

const minutes = (L: Lines, sec: number) => {
  const n = Math.max(0, Math.floor(sec / 60));
  return fillPrompt(n === 1 ? L.oneMinute : L.manyMinutes, { n });
};

const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();
const clip = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);

/**
 * What a rebuilt interviewer process is shown first: the last `limit` turns word for word, and one short paragraph for
 * anything older. Empty when nothing has been said yet.
 */
export function historyMessage(turns: PromptTurn[], limit = 40): string {
  if (!turns.length) return "";
  const L = lines();
  const row = (t: PromptTurn, max?: number) => {
    const text = oneLine(inert(t.text));
    return fillPrompt(t.who === "me" ? L.historyCandidateTurn : L.historyInterviewerTurn, { text: max ? clip(text, max) : text });
  };
  const older = turns.slice(0, Math.max(0, turns.length - limit));
  return renderPrompt("interview/history", {
    olderCount: older.length,
    older: older.length ? clip(older.map((t) => row(t, 90)).join(" | "), 1200) : "",
    turns: turns.slice(-limit).map((t) => row(t)).join("\n"),
  });
}

/** The user message for one turn of the conversation. */
export function turnMessage(t: TurnInput): string {
  const L = lines();
  const content = t.workspace?.content ?? "";
  const clipped = content.length > MAX_WORKSPACE_CHARS;
  const language = t.workspace ? (t.workspace.language && /^[\w+#.-]{1,20}$/.test(t.workspace.language) ? t.workspace.language : "text") : "";
  return renderPrompt("interview/turn", {
    elapsed: minutes(L, t.elapsedSec),
    left: minutes(L, t.timeBoxMin * 60 - t.elapsedSec),
    hints: t.hintsUsed,
    event: t.event ?? "",
    heard: t.heard ? inert(t.heard) : "",
    language,
    workspace: t.workspace ? inert(clipped ? content.slice(0, MAX_WORKSPACE_CHARS) : content) : "",
    clipped: clipped ? "yes" : "",
    source: t.me ? t.me.source : "",
    speech: t.me ? inert(t.me.text) : "",
  });
}

/** How the interviewer's Claude process is started: no tools at all, one long-lived streaming process. */
export function interviewerOptions(
  round: PromptRound,
  settings: PromptSettings,
  job?: PromptJob | null,
): Pick<RunOptions, "tools" | "systemPrompt" | "effort" | "inputFormat" | "includePartialMessages"> {
  return { tools: "", systemPrompt: systemPrompt(round, settings, job), effort: "low", inputFormat: "stream-json", includePartialMessages: true };
}

// ---------------------------------------------------------------------------------------------------------
// Analysis prompts (contracts/report.schema.json). Each one asks for a single JSON object; lib/interview/interviewValidate.ts
// checks the shape and that every quote is word for word in the turn it cites. When the first answer is rejected, the
// reasons go back in `rejected` and the same question is asked once more.

/** At most this many of my turns are sent for emotion tagging in one round (the latest ones). */
export const AFFECT_MAX_TURNS = 60;

const secs = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

/** One turn per line: its number, who spoke, and for the candidate's turns the numbers that carry mood (pace, pauses). */
export function renderTranscript(turns: Turn[], maxChars = 700): string {
  const L = lines();
  const count = (n: number, one: string, many: string) => fillPrompt(n === 1 ? one : many, { n });
  return turns
    .map((t) => {
      const text = clip(oneLine(inert(t.text)), maxChars);
      if (t.who === "interviewer") return fillPrompt(L.interviewerTurn, { k: t.k, text });
      const s = t.signals;
      const bits: string[] = [t.source === "typed" ? L.typed : L.spoken];
      if (s) {
        bits.push(fillPrompt(L.words, { n: s.wordCount }));
        if (t.source === "voice" && s.wpm > 0) bits.push(fillPrompt(L.wpm, { n: s.wpm }));
        if (s.pauseBeforeMs >= 1500) bits.push(fillPrompt(L.pauseBefore, { s: secs(s.pauseBeforeMs) }));
        if (s.longestPauseMs >= 3000) bits.push(fillPrompt(L.pauseInside, { s: secs(s.longestPauseMs) }));
        if (s.fillers) bits.push(count(s.fillers, L.oneFiller, L.manyFillers));
        if (s.hedges) bits.push(count(s.hedges, L.oneHedge, L.manyHedges));
      }
      if (t.bargeIn) bits.push(L.talkedOver);
      return fillPrompt(L.candidateTurn, { k: t.k, bits: bits.join(", "), text });
    })
    .join("\n");
}

/** The candidate turns that get an emotion sample: all of mine, at most AFFECT_MAX_TURNS, the latest ones. */
export function affectCandidates(turns: Turn[]): Turn[] {
  return turns.filter((t) => t.who === "me").slice(-AFFECT_MAX_TURNS);
}

export function affectPrompt(input: { round: Pick<Round, "type" | "topic">; turns: Turn[]; candidates: Turn[]; rejected?: string[] }): string {
  return renderPrompt("interview/affect", {
    roundLabel: ROUND_LABEL[input.round.type],
    turns: input.candidates.map((t) => t.k).join(", "),
    labels: AFFECT_LABELS.join(", "),
    transcript: renderTranscript(input.turns),
    rejected: bullets(input.rejected, 12),
  });
}

export type RubricInput = {
  round: Pick<Round, "type" | "topic" | "brief" | "timeBoxMin" | "elapsedSec" | "hintsUsed" | "turns" | "workspace">;
  metrics: DeliveryMetrics | null;
  job?: PromptJob | null;
  rejected?: string[];
};

export function rubricPrompt(input: RubricInput): string {
  const { round, metrics } = input;
  const code = workspaceView(round.workspace).trim();
  return renderPrompt("interview/rubric", {
    roundLabel: ROUND_LABEL[round.type],
    type: round.type,
    job: jobBlock(input.job, "score"),
    title: round.topic.title,
    brief: round.brief,
    minutesUsed: Math.round(round.elapsedSec / 60),
    timeBox: round.timeBoxMin,
    hintsUsed: round.hintsUsed,
    wpmMedian: metrics?.wpmMedian,
    fillerPer100: metrics?.fillerPer100,
    hedgePer100: metrics?.hedgePer100,
    longPauseCount: metrics?.longPauseCount,
    clarifyingQuestions: metrics?.clarifyingQuestions,
    dimensions: RUBRICS[round.type].map((d) => `- ${d.key}: ${d.label}, ${d.hint}`).join("\n"),
    verdicts: VERDICTS.join(", "),
    firstKey: RUBRICS[round.type][0].key,
    transcript: renderTranscript(round.turns, 900),
    code: code ? inert(code.slice(0, 8000)) : "",
    codeLanguage: round.workspace.kind === "code" ? (round.workspace.language ?? "text") : "text",
    rejected: bullets(input.rejected, 12),
  });
}

export type SummaryInput = {
  rounds: Pick<Round, "i" | "type" | "topic" | "turns" | "score" | "affect">[];
  delivery: Pick<LoopDelivery, "wpmMedian" | "fillerPer100" | "hedgePer100" | "longPauseCount">;
  overall: number;
  job?: PromptJob | null;
  rejected?: string[];
};

const effective = (a: { label: AffectLabel; override: AffectLabel | null }) => a.override ?? a.label;

export function loopSummaryPrompt(input: SummaryInput): string {
  const blocks = input.rounds
    .filter((r) => r.score || r.turns.length)
    .map((r) => {
      const counts: Record<string, number> = {};
      for (const a of r.affect) counts[effective(a)] = (counts[effective(a)] ?? 0) + 1;
      return renderPrompt("interview/summary-round", {
        round: r.i,
        roundLabel: ROUND_LABEL[r.type as RoundType],
        title: r.topic.title,
        score: r.score ? "yes" : "",
        overall: r.score?.overall,
        verdict: r.score?.verdict,
        strengths: r.score?.strengths.join("; "),
        improvements: r.score?.improvements.join("; "),
        feelings: Object.entries(counts)
          .map(([l, n]) => `${l} ${n}`)
          .join(", "),
        transcript: renderTranscript(r.turns.filter((t) => t.who === "me").slice(-25), 400),
      });
    });
  return renderPrompt("interview/summary", {
    job: jobBlock(input.job, "score"),
    overall: input.overall,
    wpmMedian: input.delivery.wpmMedian,
    fillerPer100: input.delivery.fillerPer100,
    hedgePer100: input.delivery.hedgePer100,
    longPauseCount: input.delivery.longPauseCount,
    rounds: blocks.join("\n\n"),
    labels: AFFECT_LABELS.join(", "),
    rejected: bullets(input.rejected, 12),
  });
}
