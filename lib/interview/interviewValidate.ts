// Checks the JSON that the analysis jobs get back from Claude (contracts/report.schema.json) and enforces the rule that
// makes the report trustworthy: every evidence quote must be a verbatim substring of the turn it cites (case,
// whitespace and quote style normalised). Anything else is rejected and the caller retries once.
// Pure and client-safe. Unknown extra keys are dropped (not rejected) and over-long free text is clipped, because
// neither changes what the report claims; quotes, numbers, enums and counts are never repaired.

import {
  ACTIONS_COUNT,
  AFFECT_LABELS,
  EVIDENCE_MAX,
  EVIDENCE_MIN,
  OVERALL_MAX,
  SCORE_MAX,
  SCORE_MIN,
  VERDICTS,
  isOneOf,
  rubricKeys,
  type AffectLabel,
  type EmotionMoment,
  type EvidenceRef,
  type RoundType,
  type Turn,
  type Verdict,
} from "./interviewTypes";

export type Validation<T> = { ok: true; value: T } | { ok: false; errors: string[] };

export type AffectOutput = {
  kind: "affect";
  samples: { k: number; label: AffectLabel; valence: number; arousal: number; certainty: number; evidence: string[]; context: string }[];
};
export type RubricOutput = {
  kind: "rubric";
  dimensions: { key: string; score: number; evidence: EvidenceRef[]; comment: string }[];
  overall: number;
  verdict: Verdict;
  strengths: string[];
  improvements: string[];
  actions: string[];
};
export type LoopSummaryOutput = {
  kind: "loop-summary";
  summary: string;
  actions: string[];
  emotionNotes: string[];
  moments: EmotionMoment[];
};

const QUOTE_MIN = 3;
const QUOTE_MAX = 240;

/** Trim, lower-case, collapse whitespace, and make curly quotes straight. */
export function normalise(s: string): string {
  return s
    .toLowerCase()
    .replace(/[‘’ʼ]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\s+/g, " ")
    .trim();
}

/** True when `quote` appears word for word in `turnText` after normalising both. An empty quote is never verbatim. */
export function isVerbatim(quote: string, turnText: string): boolean {
  const q = normalise(quote);
  return q.length > 0 && normalise(turnText).includes(q);
}

// ---------------------------------------------------------------------------------------------------------

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isInt = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v);
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const inRange = (v: unknown, lo: number, hi: number): v is number => isNum(v) && v >= lo && v <= hi;

/** Over-long text is cut after the last whole sentence that fits (at least a third of the limit), else at a word with "…". */
export function clip(s: string, max: number): string {
  const t = s.trim();
  if (t.length <= max) return t;
  const head = t.slice(0, max);
  const stop = Math.max(head.lastIndexOf(". "), head.lastIndexOf("? "), head.lastIndexOf("! "));
  if (stop >= max / 3) return head.slice(0, stop + 1);
  const space = head.slice(0, max - 1).lastIndexOf(" ");
  return (space > 0 ? head.slice(0, space) : head.slice(0, max - 1)).trimEnd() + "…";
}

/** A string field with a maximum length that is clipped, not rejected. */
function text(v: unknown, max: number, where: string, errors: string[], allowEmpty = false): string {
  if (typeof v !== "string" || (!allowEmpty && !v.trim())) {
    errors.push(`${where} must be a non-empty string`);
    return "";
  }
  return clip(v, max);
}

function textList(v: unknown, min: number, max: number, itemMax: number, where: string, errors: string[]): string[] {
  if (!Array.isArray(v)) {
    errors.push(`${where} must be a list`);
    return [];
  }
  if (v.length < min || v.length > max) errors.push(`${where} must have ${min === max ? `exactly ${min}` : `${min} to ${max}`} items, got ${v.length}`);
  return v.map((x, i) => text(x, itemMax, `${where}[${i}]`, errors));
}

function checkQuote(quote: unknown, turn: Turn | undefined, k: number, where: string, errors: string[]): string {
  if (typeof quote !== "string" || quote.length < QUOTE_MIN || quote.length > QUOTE_MAX) {
    errors.push(`${where}: a quote must be a string of ${QUOTE_MIN} to ${QUOTE_MAX} characters`);
    return typeof quote === "string" ? quote : "";
  }
  if (!turn) errors.push(`${where}: turn ${k} does not exist`);
  else if (!isVerbatim(quote, turn.text)) errors.push(`${where}: the quote "${quote.slice(0, 60)}" is not word for word in turn ${k}`);
  return quote;
}

function fail<T>(errors: string[]): Validation<T> {
  return { ok: false, errors };
}

// ---------------------------------------------------------------------------------------------------------

/** `candidates` are the turns (mine) that were sent for tagging; there must be exactly one sample for each. */
export function validateAffect(raw: unknown, candidates: Turn[]): Validation<AffectOutput> {
  if (!isObj(raw) || raw.kind !== "affect") return fail(['expected an object with kind "affect"']);
  if (!Array.isArray(raw.samples)) return fail(["samples must be a list"]);
  const errors: string[] = [];
  const byK = new Map(candidates.map((t) => [t.k, t]));
  const seen = new Set<number>();
  const samples: AffectOutput["samples"] = [];

  raw.samples.forEach((s, i) => {
    const where = `samples[${i}]`;
    if (!isObj(s)) return void errors.push(`${where} must be an object`);
    const k = s.k;
    if (!isInt(k) || k < 0) return void errors.push(`${where}.k must be a whole number 0 or more`);
    const turn = byK.get(k);
    if (!turn) return void errors.push(`${where}: turn ${k} was not one of the turns to tag`);
    if (seen.has(k)) return void errors.push(`${where}: turn ${k} appears more than once`);
    seen.add(k);
    if (!isOneOf(AFFECT_LABELS, s.label)) errors.push(`${where}.label must be one of ${AFFECT_LABELS.join(", ")} (turn ${k})`);
    if (!inRange(s.valence, -1, 1)) errors.push(`${where}.valence must be a number from -1 to 1 (turn ${k})`);
    if (!inRange(s.arousal, 0, 1)) errors.push(`${where}.arousal must be a number from 0 to 1 (turn ${k})`);
    if (!inRange(s.certainty, 0, 1)) errors.push(`${where}.certainty must be a number from 0 to 1 (turn ${k})`);

    let evidence: string[] = [];
    if (!Array.isArray(s.evidence) || s.evidence.length < EVIDENCE_MIN || s.evidence.length > EVIDENCE_MAX) {
      errors.push(`${where}.evidence must have ${EVIDENCE_MIN} to ${EVIDENCE_MAX} quotes (turn ${k})`);
    } else {
      evidence = s.evidence.map((q, j) => checkQuote(q, turn, k, `${where}.evidence[${j}] (turn ${k})`, errors));
    }
    const context = text(s.context, 160, `${where}.context`, errors, true);
    samples.push({
      k,
      label: s.label as AffectLabel,
      valence: s.valence as number,
      arousal: s.arousal as number,
      certainty: s.certainty as number,
      evidence,
      context,
    });
  });

  for (const t of candidates) if (!seen.has(t.k)) errors.push(`turn ${t.k} has no sample; give exactly one sample for every turn`);
  return errors.length ? fail(errors) : { ok: true, value: { kind: "affect", samples } };
}

export function validateRubric(raw: unknown, roundType: RoundType, turns: Turn[]): Validation<RubricOutput> {
  if (!isObj(raw) || raw.kind !== "rubric") return fail(['expected an object with kind "rubric"']);
  const errors: string[] = [];
  const byK = new Map(turns.map((t) => [t.k, t]));
  const keys = rubricKeys(roundType);
  const dimensions: RubricOutput["dimensions"] = [];

  if (!Array.isArray(raw.dimensions) || raw.dimensions.length < 4 || raw.dimensions.length > 8) {
    errors.push("dimensions must be a list of 4 to 8 items");
  } else {
    const used = new Set<string>();
    raw.dimensions.forEach((d, i) => {
      const where = `dimensions[${i}]`;
      if (!isObj(d)) return void errors.push(`${where} must be an object`);
      const key = typeof d.key === "string" ? d.key : "";
      if (!keys.includes(key)) errors.push(`${where}.key "${key}" is not in the ${roundType} rubric (${keys.join(", ")})`);
      else if (used.has(key)) errors.push(`${where}.key "${key}" is used twice`);
      used.add(key);
      if (!isInt(d.score) || d.score < SCORE_MIN || d.score > SCORE_MAX) errors.push(`${where}.score must be a whole number ${SCORE_MIN} to ${SCORE_MAX}`);
      const evidence: EvidenceRef[] = [];
      if (!Array.isArray(d.evidence) || d.evidence.length > EVIDENCE_MAX) errors.push(`${where}.evidence must be a list of at most ${EVIDENCE_MAX} items`);
      else {
        d.evidence.forEach((e, j) => {
          const w2 = `${where}.evidence[${j}]`;
          if (!isObj(e) || !isInt(e.k) || e.k < 0) return void errors.push(`${w2} must be { k, quote }`);
          evidence.push({ k: e.k, quote: checkQuote(e.quote, byK.get(e.k), e.k, w2, errors) });
        });
      }
      dimensions.push({ key, score: d.score as number, evidence, comment: text(d.comment, 400, `${where}.comment`, errors, true) });
    });
  }

  if (!isInt(raw.overall) || raw.overall < 0 || raw.overall > OVERALL_MAX) errors.push(`overall must be a whole number 0 to ${OVERALL_MAX}`);
  if (!isOneOf(VERDICTS, raw.verdict)) errors.push(`verdict must be one of ${VERDICTS.join(", ")}`);
  const strengths = textList(raw.strengths, 1, 5, 200, "strengths", errors);
  const improvements = textList(raw.improvements, 1, 5, 200, "improvements", errors);
  const actions = textList(raw.actions, 1, ACTIONS_COUNT, 200, "actions", errors);

  return errors.length
    ? fail(errors)
    : { ok: true, value: { kind: "rubric", dimensions, overall: raw.overall as number, verdict: raw.verdict as Verdict, strengths, improvements, actions } };
}

/** `rounds[i]` are the turns of round i (the same index as `Round.i`). */
export function validateLoopSummary(raw: unknown, rounds: Turn[][]): Validation<LoopSummaryOutput> {
  if (!isObj(raw) || raw.kind !== "loop-summary") return fail(['expected an object with kind "loop-summary"']);
  const errors: string[] = [];
  const summary = text(raw.summary, 700, "summary", errors);
  const actions = textList(raw.actions, ACTIONS_COUNT, ACTIONS_COUNT, 200, "actions", errors);
  const emotionNotes = textList(raw.emotionNotes, 0, 4, 240, "emotionNotes", errors);
  const moments: EmotionMoment[] = [];

  if (!Array.isArray(raw.moments) || raw.moments.length > 6) errors.push("moments must be a list of at most 6 items");
  else {
    raw.moments.forEach((m, i) => {
      const where = `moments[${i}]`;
      if (!isObj(m)) return void errors.push(`${where} must be an object`);
      if (!isInt(m.round) || m.round < 0 || !isInt(m.k) || m.k < 0) return void errors.push(`${where}.round and ${where}.k must be whole numbers`);
      if (!isOneOf(AFFECT_LABELS, m.label)) errors.push(`${where}.label must be one of ${AFFECT_LABELS.join(", ")}`);
      const turn = rounds[m.round]?.find((t) => t.k === m.k);
      if (!rounds[m.round]) errors.push(`${where}: round ${m.round} does not exist`);
      const quote = checkQuote(m.quote, turn, m.k, `${where} (round ${m.round})`, errors);
      moments.push({
        round: m.round,
        k: m.k,
        label: m.label as AffectLabel,
        quote,
        context: text(m.context, 160, `${where}.context`, errors, true),
        tip: text(m.tip, 240, `${where}.tip`, errors, true),
      });
    });
  }
  return errors.length ? fail(errors) : { ok: true, value: { kind: "loop-summary", summary, actions, emotionNotes, moments } };
}

export type AnalysisContext = { candidates?: Turn[]; roundType?: RoundType; turns?: Turn[]; rounds?: Turn[][] };
export type AnalysisOutput = AffectOutput | RubricOutput | LoopSummaryOutput;

/** Dispatch on `kind`, using the context the job had when it asked the question. */
export function validateAnalysis(raw: unknown, ctx: AnalysisContext): Validation<AnalysisOutput> {
  const kind = isObj(raw) ? raw.kind : undefined;
  if (kind === "affect") return validateAffect(raw, ctx.candidates ?? []);
  if (kind === "rubric") return validateRubric(raw, ctx.roundType ?? "dsa", ctx.turns ?? []);
  if (kind === "loop-summary") return validateLoopSummary(raw, ctx.rounds ?? []);
  return fail([`unknown kind ${JSON.stringify(kind)}; expected affect, rubric or loop-summary`]);
}
