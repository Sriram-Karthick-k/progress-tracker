import { NextRequest, NextResponse } from "next/server";
import { findClaude, jobView, startJob, stopJob, type JobTrack } from "@/lib/claudeJob";
import { LOCAL_ONLY_MESSAGE, isLocalRequest } from "@/lib/localOnly";
import type { Ceiling } from "@/lib/practiceParse";

// Creating a practice session by running the user's `claude` CLI (lib/claudeJob.ts).
//
// GET     -> { available, job }  is the CLI there, and the current or last job
// POST    -> { track: "dsa" | "mysql" | "lld" | "hld", count, timeBoxMinutes?, difficulty?: "easy" | "medium" | "hard" }  starts a job (one at a time)
// DELETE  -> stops the running job

export const dynamic = "force-dynamic";
const EDITABLE = process.env.NEXT_PUBLIC_NOTES_READONLY !== "1";

export async function GET(req: NextRequest) {
  if (!isLocalRequest(req)) return NextResponse.json({ available: false, job: null, reason: LOCAL_ONLY_MESSAGE });
  return NextResponse.json({ available: EDITABLE && !!findClaude(), job: jobView() });
}

export async function POST(req: NextRequest) {
  if (!isLocalRequest(req)) return NextResponse.json({ error: LOCAL_ONLY_MESSAGE }, { status: 403 });
  if (!EDITABLE) return NextResponse.json({ error: "Editing is disabled on this build." }, { status: 403 });
  const body = await req.json().catch(() => null);
  const track = body?.track as JobTrack;
  const box = body?.timeBoxMinutes == null ? null : Number(body.timeBoxMinutes); // null = the default for the kind
  const difficulty = body?.difficulty == null ? null : (body.difficulty as Ceiling); // null = the usual ramp up to Hard
  const r = startJob(track, Number(body?.count), box, difficulty);
  return r.ok ? NextResponse.json({ job: r.job }) : NextResponse.json({ error: r.error }, { status: 400 });
}

export async function DELETE(req: NextRequest) {
  if (!isLocalRequest(req)) return NextResponse.json({ error: LOCAL_ONLY_MESSAGE }, { status: 403 });
  return NextResponse.json({ stopped: stopJob(), job: jobView() });
}
