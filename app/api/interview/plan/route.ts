import { NextRequest, NextResponse } from "next/server";
import { store } from "@/lib/interview";
import { claudeAsk } from "@/lib/claudeAsk";
import { generatePlan, parseJobInput } from "@/lib/interviewPlan";
import { fail, guardWrite } from "@/lib/interviewRoute";

// POST /api/interview/plan -> Claude reads a pasted job description (and the company, when given) and proposes the rounds.
//   Body { description, company? }. 200 { plan: { summary, level, skills, rounds: [{ type, timeBoxMin, ceiling?, why }] } }.
//   Nothing is saved: the builder shows the rounds, I may change them, and Start sends them to POST /api/interview.
//   400 the body is not the right shape, 422 the description is too short or too long, 502 Claude could not plan it.

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const PLANNER = "You are an experienced engineering interviewer who plans interview loops. Follow the user's instructions exactly and reply with the single JSON object they ask for, nothing else.";

export async function POST(req: NextRequest) {
  const blocked = guardWrite(req);
  if (blocked) return blocked;

  const body: unknown = await req.json().catch(() => null);
  if (body === null) return fail("The request body must be JSON.", 400);
  const input = parseJobInput(body);
  if (!input.ok) return fail(input.error, input.status ?? (typeof (body as { description?: unknown })?.description === "string" ? 422 : 400));

  const result = await generatePlan(
    { ...input.value, profile: store.readProfile() },
    { ask: (prompt) => claudeAsk(prompt, { system: PLANNER, effort: "low", maxMinutes: 1.5 }) },
  ).catch((e: Error) => ({ ok: false as const, error: `The interview could not be planned: ${e.message}` }));
  if (!result.ok) return fail(result.error, 502);
  return NextResponse.json({ plan: result.plan });
}
