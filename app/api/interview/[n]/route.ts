import { NextRequest, NextResponse } from "next/server";
import { isLocalRequest, LOCAL_ONLY_MESSAGE } from "@/lib/server/localOnly";
import { store, publicLoop } from "@/lib/interview/interview";
import { applyPatch, parsePatch } from "@/lib/interview/interviewApi";
import { closeBrain, closeBrainsOfLoop } from "@/lib/interview/interviewBrain";
import { analysisStatus, startAnalysis } from "@/lib/interview/interviewAnalyze";
import { deleteReportNote, writeReportNote } from "@/lib/interview/interviewNote";
import { fail, guardWrite, loopNumber } from "@/lib/interview/interviewRoute";

// GET   /api/interview/{n} -> the loop as the browser may see it: no hidden notes and no title of a blind round
//                             until the loop is done. A phone may read it only when it is done.
// PATCH /api/interview/{n} -> one action: ready, start, pause, resume, abandon, round.start, round.end, workspace, override,
//                             reanalyze, round.skip. Ending a round starts its analysis in the background (see ./analyze).
//                             Each is checked against the allowed moves of lib/interview/interviewState.ts (409 with the reason).
//                             `elapsedSec` is the page's round clock; the server keeps it, capped by the wall clock.
// DELETE /api/interview/{n} -> removes the interview for good: its folder (session and my recorded audio) and its report note.
//                             Refused with 409 while a round is live or the report is being written. The number is never reused.

export const dynamic = "force-dynamic";

type Ctx = { params: { n: string } };

export async function GET(req: NextRequest, { params }: Ctx) {
  const n = loopNumber(params.n);
  const loop = n === null ? null : store.readLoop(n);
  if (!loop) return fail("There is no such interview.", 404);
  if (loop.status !== "done" && !isLocalRequest(req)) return fail(LOCAL_ONLY_MESSAGE, 403);
  return NextResponse.json(publicLoop(loop));
}

export async function PATCH(req: NextRequest, { params }: Ctx) {
  const blocked = guardWrite(req);
  if (blocked) return blocked;
  const n = loopNumber(params.n);
  const loop = n === null ? null : store.readLoop(n);
  if (n === null || !loop) return fail("There is no such interview.", 404);

  const parsed = parsePatch(await req.json().catch(() => null));
  if (!parsed.ok) return fail(parsed.error, parsed.status ?? 400);
  const action = parsed.value;

  const moved = applyPatch(loop, action, new Date().toISOString());
  if (!moved.ok) return fail(moved.refusal, 409);

  // A re-analysis writes nothing itself: it only starts the job, and one job at a time per interview.
  if (action.action === "reanalyze") {
    if (analysisStatus(n).status === "running") return fail("An analysis is already running for this interview.", 409);
    return NextResponse.json({ analysis: startAnalysis(n, action.round) }, { status: 202 });
  }
  store.writeLoop(moved.value);
  if (action.action === "override") writeReportNote(moved.value); // the note counts the corrected emotions

  // The interviewer of a round that is over, or of a loop that is no longer running, is not needed any more.
  if (action.action === "round.end") {
    closeBrain(`${n}:${action.round}`);
    startAnalysis(n, action.round);
  }
  if (action.action === "abandon") closeBrainsOfLoop(n);

  // Skipping the last round left means there is nothing more to play: the report is written from the rounds already done.
  if (action.action === "round.skip" && moved.value.status === "analyzing") startAnalysis(n, "waiting");

  // A workspace save happens every few seconds: answer with just a receipt, not the whole loop.
  if (action.action === "workspace") return NextResponse.json({ ok: true });
  return NextResponse.json(publicLoop(store.readLoop(n) ?? moved.value));
}

export async function DELETE(req: NextRequest, { params }: Ctx) {
  const blocked = guardWrite(req);
  if (blocked) return blocked;
  const n = loopNumber(params.n);
  const loop = n === null ? null : store.readLoop(n);
  if (n === null || !loop) return fail("There is no such interview.", 404);
  if (loop.status === "live") return fail("This interview is running. Pause or end it first.", 409);
  if (analysisStatus(n).status === "running") return fail("The report of this interview is being written. Try again in a moment.", 409);
  closeBrainsOfLoop(n);
  try {
    store.deleteLoop(n);
  } catch (e) {
    return fail(`The interview could not be deleted: ${(e as Error).message}`, 500);
  }
  return NextResponse.json({ deleted: n, note: deleteReportNote(n) });
}
