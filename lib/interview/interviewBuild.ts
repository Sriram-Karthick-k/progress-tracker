// Building a loop: the presets, and reading the builder's request into a checked list of rounds (data-model.md
// `Loop.preset`, `Loop.rounds`, `Round.type`, `Round.timeBoxMin`, `Topic.kind`). Pure and client-safe: the builder page
// uses the same presets the server checks against. Choosing the actual topics and writing the hidden notes is
// lib/interview/interviewPick.ts (server-only).

import type { Parsed } from "./interviewApi";
import { SKILLS_MAX, parseJobInput } from "./interviewJob";
import { clip } from "./interviewValidate";
import {
  CEILING_VALUES,
  DEFAULT_TIME_BOX,
  PERSONAS,
  PRESETS,
  ROUNDS_MAX,
  ROUNDS_MIN,
  ROUND_TYPES,
  TIME_BOX_MAX,
  TIME_BOX_MIN,
  isOneOf,
  type Ceiling,
  type JobContext,
  type Persona,
  type Preset,
  type RoundType,
} from "./interviewTypes";

/** What a round is about, as the builder asks for it. `auto` lets the server pick (weak spots first). */
export type TopicSpec = { kind: "auto" } | { kind: "problem" | "resource"; ref: string } | { kind: "free"; title: string };

export type RoundSpec = { type: RoundType; timeBoxMin: number; ceiling?: Ceiling; topic: TopicSpec };

export type BuildRequest = {
  preset: Preset;
  rounds: RoundSpec[];
  /** Only the settings a loop may choose for itself; everything else stays as saved. */
  settings: { persona?: Persona; ceiling?: Ceiling };
  /** The job description the rounds were planned from; only for the preset "auto", null otherwise. */
  job: JobContext | null;
};

const spec = (type: RoundType): RoundSpec => ({ type, timeBoxMin: DEFAULT_TIME_BOX[type], topic: { kind: "auto" } });

/** The rounds each preset starts with. A custom loop starts empty: the builder fills it. */
export const PRESET_ROUNDS: Record<Preset, RoundSpec[]> = {
  auto: [],
  full: (["dsa", "lld", "hld", "final"] as const).map(spec),
  dsa: [spec("dsa")],
  design: (["lld", "hld"] as const).map(spec),
  custom: [],
};

export const PRESET_LABEL: Record<Preset, string> = { auto: "From a job description", full: "Full loop", dsa: "DSA only", design: "Design pair", custom: "Custom" };

export const totalMinutes = (rounds: Pick<RoundSpec, "timeBoxMin">[]) => rounds.reduce((sum, r) => sum + r.timeBoxMin, 0);

export const TITLE_MAX = 120;
const REF_MAX = 80;

const bad = (error: string): { ok: false; error: string } => ({ ok: false, error });
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

function parseTopic(v: unknown, where: string): Parsed<TopicSpec> {
  if (v === undefined) return { ok: true, value: { kind: "auto" } };
  if (!isObject(v)) return bad(`${where}: topic must be an object.`);
  switch (v.kind) {
    case "auto":
      return { ok: true, value: { kind: "auto" } };
    case "problem":
    case "resource": {
      if (typeof v.ref !== "string" || !v.ref.trim() || v.ref.length > REF_MAX) return bad(`${where}: a ${v.kind} topic needs a ref.`);
      return { ok: true, value: { kind: v.kind, ref: v.ref.trim() } };
    }
    case "free": {
      const title = typeof v.title === "string" ? v.title.trim() : "";
      if (!title || title.length > TITLE_MAX) return bad(`${where}: a free topic needs a title of 1 to ${TITLE_MAX} characters.`);
      return { ok: true, value: { kind: "free", title } };
    }
    default:
      return bad(`${where}: topic kind must be auto, problem, resource or free.`);
  }
}

function parseRound(v: unknown, i: number): Parsed<RoundSpec> {
  const where = `Round ${i + 1}`;
  if (!isObject(v)) return bad(`${where} must be an object.`);
  if (!isOneOf(ROUND_TYPES, v.type)) return bad(`${where}: type must be ${ROUND_TYPES.join(", ")}.`);
  const timeBoxMin = v.timeBoxMin === undefined ? DEFAULT_TIME_BOX[v.type] : v.timeBoxMin;
  if (typeof timeBoxMin !== "number" || !Number.isInteger(timeBoxMin) || timeBoxMin < TIME_BOX_MIN || timeBoxMin > TIME_BOX_MAX) {
    return bad(`${where}: the time box is ${TIME_BOX_MIN} to ${TIME_BOX_MAX} minutes.`);
  }
  if (v.ceiling !== undefined && !isOneOf(CEILING_VALUES, v.ceiling)) return bad(`${where}: the ceiling is easy, medium or hard.`);
  const topic = parseTopic(v.topic, where);
  if (!topic.ok) return topic;
  return { ok: true, value: { type: v.type, timeBoxMin, ...(v.ceiling !== undefined ? { ceiling: v.ceiling } : {}), topic: topic.value } };
}

/** What Claude read out of the job, as the builder sends it back with the interview: checked and kept short. */
function parseJob(v: unknown): Parsed<JobContext> {
  if (!isObject(v)) return bad("An interview from a job description needs the job description.");
  const base = parseJobInput(v);
  if (!base.ok) return base;
  const skills: string[] = [];
  if (Array.isArray(v.skills)) {
    for (const s of v.skills) {
      const t = typeof s === "string" ? clip(s, 40) : "";
      if (t && !skills.some((x) => x.toLowerCase() === t.toLowerCase())) skills.push(t);
    }
  }
  return {
    ok: true,
    value: {
      ...base.value,
      summary: typeof v.summary === "string" ? clip(v.summary, 400) : "",
      level: typeof v.level === "string" ? clip(v.level, 80) : "",
      skills: skills.slice(0, SKILLS_MAX),
    },
  };
}

/** POST /api/interview body to a checked request. The server picks the topics and writes the notes afterwards. */
export function parseBuild(body: unknown): Parsed<BuildRequest> {
  if (!isObject(body)) return bad("The request body must be a JSON object.");
  const preset = body.preset ?? "dsa";
  if (!isOneOf(PRESETS, preset)) return bad(`Unknown preset. Use ${PRESETS.join(", ")}.`);

  let rounds: RoundSpec[];
  if (body.rounds === undefined || (Array.isArray(body.rounds) && body.rounds.length === 0 && preset !== "custom")) {
    rounds = PRESET_ROUNDS[preset].map((r) => ({ ...r, topic: { ...r.topic } }));
  } else {
    if (!Array.isArray(body.rounds)) return bad("rounds must be a list.");
    if (body.rounds.length < ROUNDS_MIN) return bad(`An interview needs at least ${ROUNDS_MIN} round.`);
    if (body.rounds.length > ROUNDS_MAX) return bad(`An interview can have at most ${ROUNDS_MAX} rounds.`);
    rounds = [];
    for (const [i, raw] of body.rounds.entries()) {
      const r = parseRound(raw, i);
      if (!r.ok) return r;
      rounds.push(r.value);
    }
  }
  if (rounds.length < ROUNDS_MIN) return bad(preset === "auto" ? "Plan the rounds from the job description first." : `A custom interview needs at least ${ROUNDS_MIN} round.`);

  let job: JobContext | null = null;
  if (preset === "auto") {
    const parsedJob = parseJob(body.job);
    if (!parsedJob.ok) return parsedJob;
    job = parsedJob.value;
  }

  const given = isObject(body.settings) ? body.settings : {};
  const settings: BuildRequest["settings"] = {};
  if (given.persona !== undefined) {
    if (!isOneOf(PERSONAS, given.persona)) return bad(`Unknown persona. Use ${PERSONAS.join(", ")}.`);
    settings.persona = given.persona;
  }
  if (given.ceiling !== undefined) {
    if (!isOneOf(CEILING_VALUES, given.ceiling)) return bad("The ceiling is easy, medium or hard.");
    settings.ceiling = given.ceiling;
  }
  return { ok: true, value: { preset, rounds, settings, job } };
}
