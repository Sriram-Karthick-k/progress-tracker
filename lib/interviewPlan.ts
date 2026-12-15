// Planning an interview from a job description (pure; Claude is passed in). I paste the job (and maybe the company), Claude
// reads it and proposes the rounds: which kinds, in which order, how long, how hard the coding is, and which part of the
// job made it choose each one. The proposal comes back to the builder as an ordinary round list I can still change, so
// nothing here decides on its own; and nothing here invents a question (the questions are written when the interview starts).

import { askValidated } from "./claudeAsk";
import { COMPANY_MAX, JOB_MAX, JOB_MIN, SKILLS_MAX, parseJobInput } from "./interviewJob";

export { COMPANY_MAX, JOB_MAX, JOB_MIN, SKILLS_MAX, parseJobInput };
import type { Parsed } from "./interviewApi";
import {
  CEILING_VALUES,
  ROUNDS_MAX,
  ROUNDS_MIN,
  ROUND_TYPES,
  TIME_BOX_MAX,
  TIME_BOX_MIN,
  isOneOf,
  type Ceiling,
  type JobContext,
  type Profile,
  type RoundType,
} from "./interviewTypes";
import { clip, type Validation } from "./interviewValidate";

const SKILL_MAX = 40;
const SUMMARY_MAX = 400;
const LEVEL_MAX = 80;
const WHY_MAX = 160;

export type PlannedRound = { type: RoundType; timeBoxMin: number; ceiling?: Ceiling; why: string };
export type Plan = { summary: string; level: string; skills: string[]; rounds: PlannedRound[] };

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

export function planPrompt(input: { description: string; company: string | null; profile: Profile; rejected?: string[] }): string {
  const { profile } = input;
  const me = [profile.role && `role: ${profile.role}`, profile.level && `level: ${profile.level}`, profile.companyStyle && `aiming for: ${profile.companyStyle}`].filter(Boolean).join("; ");
  const lines = [
    "You plan a mock interview loop for a candidate who is applying for the job below.",
    "",
    "<job>",
    `Company: ${input.company ?? "not given"}`,
    "Description:",
    input.description,
    "</job>",
    me ? `\nAbout the candidate: ${me}.` : "",
    "",
    "Decide which rounds this job's real interview loop would most likely have, and in which order.",
    "Round types:",
    "- dsa: coding on data structures and algorithms, with a code editor",
    "- lld: low-level design, object-oriented classes and patterns, with a class sketch",
    "- hld: high-level system design, services and scale, with a whiteboard",
    "- final: a conversation about the candidate's background, projects, behaviour and fit for this job, no workspace",
    "",
    "Rules:",
    `- ${ROUNDS_MIN} to ${ROUNDS_MAX} rounds, usually 3 to 5. Only rounds this job would really have: a role with no system design in it gets no hld round, a junior role gets less design.`,
    "- Order them as real loops go: coding first, design next, the final conversation last.",
    `- timeBoxMin: whole minutes, ${TIME_BOX_MIN} to ${TIME_BOX_MAX}. Typically 45 for coding and design and 30 for the final.`,
    `- ceiling (only for dsa rounds): ${CEILING_VALUES.join(", ")}. The hardest coding problem a person at this level would be given.`,
    `- why: one sentence of at most ${WHY_MAX} characters saying which part of the job made you choose the round.`,
    "- Use what the description says. Use what you know of how the named company interviews only when you are confident of it. Never invent facts about the company.",
    "- Also read the job itself: summary (one or two sentences), level (for example \"senior backend engineer\"), and skills (the 3 to 12 technologies or skills that matter most, short names).",
    "",
    'Answer with one JSON object and nothing else: {"summary":"","level":"","skills":[""],"rounds":[{"type":"dsa","timeBoxMin":45,"ceiling":"medium","why":""}]}',
  ];
  if (input.rejected?.length) lines.push("", "Your previous answer was rejected for these reasons:", ...input.rejected.slice(0, 8).map((r) => `- ${r}`), "Fix every one of them and answer again with the complete JSON object.");
  return lines.filter((l, i, all) => !(l === "" && all[i - 1] === "")).join("\n");
}

function sentence(v: unknown, max: number, name: string, errors: string[]): string {
  if (typeof v !== "string" || !v.trim()) {
    errors.push(`${name} must be non-empty text`);
    return "";
  }
  return clip(v, max);
}

export function validatePlan(raw: unknown): Validation<Plan> {
  if (!isObject(raw)) return { ok: false, errors: ["The answer must be a JSON object with summary, level, skills and rounds."] };
  const errors: string[] = [];
  const summary = sentence(raw.summary, SUMMARY_MAX, "summary", errors);
  const level = sentence(raw.level, LEVEL_MAX, "level", errors);

  let skills: string[] = [];
  if (!Array.isArray(raw.skills)) errors.push("skills must be a list of short names");
  else {
    const seen = new Set<string>();
    for (const s of raw.skills) {
      const t = typeof s === "string" ? clip(s, SKILL_MAX) : "";
      if (t && !seen.has(t.toLowerCase())) {
        seen.add(t.toLowerCase());
        skills.push(t);
      }
    }
    skills = skills.slice(0, SKILLS_MAX);
    if (!skills.length) errors.push("skills must name at least one skill");
  }

  const rounds: PlannedRound[] = [];
  if (!Array.isArray(raw.rounds) || raw.rounds.length < ROUNDS_MIN || raw.rounds.length > ROUNDS_MAX) {
    errors.push(`rounds must have ${ROUNDS_MIN} to ${ROUNDS_MAX} items`);
  } else {
    raw.rounds.forEach((r, i) => {
      const where = `round ${i + 1}`;
      if (!isObject(r)) return errors.push(`${where} must be an object`);
      if (!isOneOf(ROUND_TYPES, r.type)) return errors.push(`${where}: type must be ${ROUND_TYPES.join(", ")}`);
      if (typeof r.timeBoxMin !== "number" || !Number.isFinite(r.timeBoxMin)) return errors.push(`${where}: timeBoxMin must be a number of minutes`);
      const why = sentence(r.why, WHY_MAX, `${where}: why`, errors);
      const timeBoxMin = Math.min(TIME_BOX_MAX, Math.max(TIME_BOX_MIN, Math.round(r.timeBoxMin)));
      const planned: PlannedRound = { type: r.type, timeBoxMin, why };
      if (r.type === "dsa" && isOneOf(CEILING_VALUES, r.ceiling)) planned.ceiling = r.ceiling;
      rounds.push(planned);
    });
  }
  if (errors.length) return { ok: false, errors };
  // the final conversation closes a loop; the other rounds stay as Claude ordered them
  const ordered = [...rounds.filter((r) => r.type !== "final"), ...rounds.filter((r) => r.type === "final")];
  return { ok: true, value: { summary, level, skills, rounds: ordered } };
}

export type PlanResult = { ok: true; plan: Plan } | { ok: false; error: string };

/** Claude's plan for a job, or a sentence to show when it could not be made. */
export async function generatePlan(input: { description: string; company: string | null; profile: Profile }, deps: { ask: (prompt: string) => Promise<string> }): Promise<PlanResult> {
  const res = await askValidated(deps, (rejected) => planPrompt({ ...input, rejected }), validatePlan);
  if (res.ok) return { ok: true, plan: res.value };
  return { ok: false, error: `The interview could not be planned: ${res.errors.slice(0, 3).join("; ")}` };
}

