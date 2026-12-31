// Planning an interview from a job description (pure; Claude is passed in). I paste the job (and maybe the company), Claude
// reads it and proposes the rounds: which kinds, in which order, how long, how hard the coding is, and which part of the
// job made it choose each one. The proposal comes back to the builder as an ordinary round list I can still change, so
// nothing here decides on its own; and nothing here invents a question (the questions are written when the interview starts).

import { askValidated } from "../claude/claudeAsk";
import { loadLabels, renderPrompt } from "../claude/promptFile";
import { bullets, fillPrompt } from "../claude/promptTemplate";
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

/** The prompt is content/prompts/interview/plan.md; this fills in the job and what is known about the candidate. */
export function planPrompt(input: { description: string; company: string | null; profile: Profile; rejected?: string[] }): string {
  const { profile } = input;
  const P = loadLabels("interview/plan-parts");
  const me = [profile.role && fillPrompt(P.role, { value: profile.role }), profile.level && fillPrompt(P.level, { value: profile.level }), profile.companyStyle && fillPrompt(P.style, { value: profile.companyStyle })].filter(Boolean).join("; ");
  return renderPrompt("interview/plan", {
    company: input.company ?? "",
    description: input.description,
    me,
    roundsMin: ROUNDS_MIN,
    roundsMax: ROUNDS_MAX,
    timeBoxMin: TIME_BOX_MIN,
    timeBoxMax: TIME_BOX_MAX,
    ceilings: CEILING_VALUES.join(", "),
    whyMax: WHY_MAX,
    rejected: bullets(input.rejected, 8),
  });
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

