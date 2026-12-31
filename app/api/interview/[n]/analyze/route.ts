import { NextRequest, NextResponse } from "next/server";
import { isLocalRequest, LOCAL_ONLY_MESSAGE } from "@/lib/server/localOnly";
import { store } from "@/lib/interview/interview";
import { applyPatch } from "@/lib/interview/interviewApi";
import { analysisStatus, startAnalysis } from "@/lib/interview/interviewAnalyze";
import { fail, guardWrite, isObject, loopNumber } from "@/lib/interview/interviewRoute";

// POST /api/interview/{n}/analyze -> start a background job (202). Body { round: 0 } for one round, { round: null } for all
//                                    rounds again, or {} for what is still waiting (a job the server lost when it restarted).
//                                    The report and its note follow once every round is done.
// GET  /api/interview/{n}/analyze -> { status: idle | running | done | failed, step, error } for the page to poll.

export const dynamic = "force-dynamic";

type Ctx = { params: { n: string } };

export async function GET(req: NextRequest, { params }: Ctx) {
  if (!isLocalRequest(req)) return fail(LOCAL_ONLY_MESSAGE, 403);
  const n = loopNumber(params.n);
  if (n === null || !store.readLoop(n)) return fail("There is no such interview.", 404);
  return NextResponse.json(analysisStatus(n));
}

export async function POST(req: NextRequest, { params }: Ctx) {
  const blocked = guardWrite(req);
  if (blocked) return blocked;
  const n = loopNumber(params.n);
  const loop = n === null ? null : store.readLoop(n);
  if (n === null || !loop) return fail("There is no such interview.", 404);

  const body: unknown = await req.json().catch(() => ({}));
  const round = isObject(body) && "round" in body ? body.round : undefined;
  if (round !== undefined && round !== null && !(typeof round === "number" && Number.isInteger(round) && round >= 0 && round < 1000)) {
    return fail("round must be a whole number, null for every round, or left out.", 400);
  }
  const checked = applyPatch(loop, { action: "reanalyze", round: round === undefined ? null : round }, new Date().toISOString());
  if (!checked.ok) return fail(checked.refusal, 409);
  if (analysisStatus(n).status === "running") return fail("An analysis is already running for this interview.", 409);

  const status = startAnalysis(n, round === undefined ? "waiting" : round);
  return NextResponse.json({ job: `${n}:${round === undefined ? "waiting" : round === null ? "all" : round}`, status: status.status }, { status: 202 });
}
