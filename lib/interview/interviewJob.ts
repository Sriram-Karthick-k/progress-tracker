// The job description I paste when I plan an interview from a job (pure, no server code, so the builder page can use it too):
// the size limits and the cleaning of what was typed. The planning itself, which needs Claude, is in lib/interview/interviewPlan.ts.

import type { Parsed } from "./interviewApi";
import type { JobContext } from "./interviewTypes";

export const JOB_MIN = 80;
export const JOB_MAX = 10_000;
export const COMPANY_MAX = 80;
export const SKILLS_MAX = 12;

const bad = (error: string): { ok: false; error: string } => ({ ok: false, error });
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** What I pasted, checked and cleaned: control characters out, line breaks kept (as \n), an empty company becomes null. */
export function parseJobInput(body: unknown): Parsed<Pick<JobContext, "description" | "company">> {
  if (!isObject(body)) return bad("Paste the job description.");
  if (typeof body.description !== "string") return bad("The job description must be text.");
  // eslint-disable-next-line no-control-regex
  const description = body.description.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim();
  if (description.length < JOB_MIN) return bad(`The job description is too short to plan from (at least ${JOB_MIN} characters).`);
  if (description.length > JOB_MAX) return bad(`The job description is too long (at most ${JOB_MAX} characters). Paste the main part of it.`);
  let company: string | null = null;
  if (body.company !== undefined && body.company !== null) {
    if (typeof body.company !== "string") return bad("The company name must be text.");
    company = body.company.replace(/\s+/g, " ").trim() || null;
    if (company && company.length > COMPANY_MAX) return bad(`The company name is at most ${COMPANY_MAX} characters.`);
  }
  return { ok: true, value: { description, company } };
}
