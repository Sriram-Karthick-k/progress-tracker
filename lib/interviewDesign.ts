// Writing the question of an LLD or HLD round (server-only, but pure: Claude is passed in).
//
// There is no list of questions in the app. Claude writes a fresh one for each design round from the study topics I
// have covered least, and is told every earlier question so it does not repeat. The answer is checked (shape, size,
// and that the title is not a repeat of an earlier one); a rejected answer is asked for once more with the reasons.
// When Claude cannot give a valid one, the caller falls back to letting the live interviewer invent it from the topics.

import { askValidated } from "./claudeAsk";
import type { JobContext, Profile } from "./interviewTypes";
import type { Validation } from "./interviewValidate";

export type DesignType = "lld" | "hld";
export type DesignTarget = { ref: string; title: string; blurb?: string };
export type DesignQuestion = { title: string; scenario: string; note: string };

const TITLE = { min: 12, max: 90 };
const SCENARIO = { min: 40, max: 700 };
const NOTE = { min: 40, max: 900 };
/** At most this many earlier questions are listed in the prompt (the newest ones). */
export const AVOID_MAX = 40;

// Words that say what kind of thing it is, not which thing: "a parking lot system" and "a parking lot" are the same question.
const FILLER = new Set(["design", "a", "an", "the", "system", "service", "application", "app", "platform", "for", "of", "with", "and", "to", "like", "in", "on", "our", "my", "that", "using", "backend", "framework", "library"]);

const significant = (title: string) => new Set(title.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter((w) => w && !FILLER.has(w)));

/** True when two titles name the same thing in other words. Titles with nothing left to compare are never called repeats. */
export function similarTitle(a: string, b: string): boolean {
  const x = significant(a);
  const y = significant(b);
  if (!x.size || !y.size) return false;
  const shared = [...x].filter((w) => y.has(w)).length;
  return shared / (x.size + y.size - shared) >= 0.6;
}

const KIND: Record<DesignType, string> = {
  lld: "low-level design (classes, interfaces and patterns for a small system, discussed out loud with a class sketch)",
  hld: "high-level system design (services, data and scale, discussed out loud with a diagram)",
};

export function designPrompt(input: { type: DesignType; targets: DesignTarget[]; avoid: string[]; profile: Profile; job?: JobContext | null; rejected?: string[] }): string {
  const avoid = input.avoid.slice(-AVOID_MAX);
  const topics = input.targets.map((t) => `- ${t.title}${t.blurb ? `: ${t.blurb}` : ""}`);
  const style = input.profile.companyStyle.trim();
  const lines = [
    `You write one question for a mock interview round on ${KIND[input.type]}, for a backend developer role.`,
    "",
    "Rules:",
    "- Pick a specific, realistic product or system that a real company runs, in any industry.",
    "- It must be different from every earlier question listed below, in substance and not only in wording: a rewording of an earlier question counts as a repeat.",
    "- Do not default to the first example most people would think of for these topics. Prefer one that is realistic but less rehearsed.",
    "- It must really exercise these topics from the candidate's own study list:",
    ...topics,
    "- It must fit a spoken interview of about 45 minutes: a clear core problem, not a whole company.",
    style ? `- Company style the candidate is aiming for: ${style}. A system that fits such a company is a good choice.` : "",
    input.job ? `- The candidate is interviewing for this job${input.job.company ? ` at ${input.job.company}` : ""}: ${input.job.summary || input.job.level}. Skills that matter: ${input.job.skills.join(", ")}. Choose a system of the kind this company or job would really build, so the question feels like the real interview, while still exercising the topics above.` : "",
    "",
    avoid.length ? "Earlier questions (do not repeat any of them):" : "",
    ...avoid.map((t) => `- ${t}`),
    avoid.length ? "" : "",
    'Answer with one JSON object and nothing else: {"title":"Design ...","scenario":"...","note":"..."}',
    `- title: starts with "Design", ${TITLE.min} to ${TITLE.max} characters, names the system.`,
    `- scenario: 2 to 4 sentences the interviewer will say in their own words to pose the question, as a short realistic situation.`,
    `- note: for the interviewer's eyes only: what a strong answer covers, the trade-offs to look for and two or three follow-up probes.`,
  ];
  if (input.rejected?.length) lines.push("", "Your previous answer was rejected for these reasons:", ...input.rejected.slice(0, 8).map((r) => `- ${r}`), "Fix every one of them and answer again with the complete JSON object.");
  return lines.filter((l, i, all) => !(l === "" && all[i - 1] === "")).join("\n");
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

function field(raw: Record<string, unknown>, key: string, range: { min: number; max: number }, errors: string[]): string {
  const v = raw[key];
  if (typeof v !== "string") {
    errors.push(`${key} must be text`);
    return "";
  }
  const t = v.trim();
  if (t.length < range.min || t.length > range.max) errors.push(`${key} must be ${range.min} to ${range.max} characters (it was ${t.length})`);
  return t;
}

export function validateDesign(raw: unknown, avoid: string[]): Validation<DesignQuestion> {
  if (!isObject(raw)) return { ok: false, errors: ["The answer must be a JSON object with title, scenario and note."] };
  const errors: string[] = [];
  const title = field(raw, "title", TITLE, errors);
  const scenario = field(raw, "scenario", SCENARIO, errors);
  const note = field(raw, "note", NOTE, errors);
  if (title && !/^design\b/i.test(title)) errors.push('title must start with "Design"');
  const repeat = title ? avoid.find((a) => similarTitle(title, a)) : undefined;
  if (repeat) errors.push(`title "${title}" is too close to the earlier question "${repeat}": pick a different system`);
  return errors.length ? { ok: false, errors } : { ok: true, value: { title, scenario, note } };
}

/** A fresh question, or null when Claude cannot give a valid one (not installed, too slow, or twice a repeat). */
export async function generateDesign(
  input: { type: DesignType; targets: DesignTarget[]; avoid: string[]; profile: Profile; job?: JobContext | null },
  deps: { ask: (prompt: string) => Promise<string> },
): Promise<DesignQuestion | null> {
  const res = await askValidated(deps, (rejected) => designPrompt({ ...input, rejected }), (raw) => validateDesign(raw, input.avoid));
  return res.ok ? res.value : null;
}
