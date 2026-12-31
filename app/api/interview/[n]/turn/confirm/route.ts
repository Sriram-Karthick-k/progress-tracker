import { NextRequest, NextResponse } from "next/server";
import { store } from "@/lib/interview/interview";
import { parseConfirm, recordInterviewerTurn } from "@/lib/interview/interviewApi";
import { fail, guardWrite, loopNumber } from "@/lib/interview/interviewRoute";

// POST /api/interview/{n}/turn/confirm
//   Body: { round, turn, spoken, t0, t1, bargeIn }
//   Writes the interviewer's turn with the words that were really heard (cut short when I talked over it).
//   Idempotent per turn: confirming the same reply again answers { ok: true, duplicate: true } and changes nothing.

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest, { params }: { params: { n: string } }) {
  const blocked = guardWrite(req);
  if (blocked) return blocked;
  const n = loopNumber(params.n);
  const loop = n === null ? null : store.readLoop(n);
  if (n === null || !loop) return fail("There is no such interview.", 404);

  const parsed = parseConfirm(await req.json().catch(() => null));
  if (!parsed.ok) return fail(parsed.error, parsed.status ?? 400);

  const recorded = recordInterviewerTurn(loop, parsed.value);
  if (!recorded.ok) return fail(recorded.refusal, 409);
  if (!recorded.value.duplicate) store.writeLoop(recorded.value.loop);
  return NextResponse.json({ ok: true, duplicate: recorded.value.duplicate });
}
