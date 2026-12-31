import { NextRequest, NextResponse } from "next/server";
import { findClaude } from "@/lib/claude/claudeRun";
import { lessonJobView, startLessonJob, stopLessonJob } from "@/lib/lesson/lessonJob";
import { LOCAL_ONLY_MESSAGE, isLocalRequest } from "@/lib/server/localOnly";

// Making a video with Claude (lib/lesson/lessonJob.ts): Claude writes the lesson, it is saved in a folder, the voice-over is made.
//
// GET     -> { available, job }  is the claude command there, and the current or last job
// POST    -> { request, folder }  starts a job (one at a time). `folder` is where it goes unless the request names another one.
// DELETE  -> stops the running job

export const dynamic = "force-dynamic";
const EDITABLE = process.env.NEXT_PUBLIC_NOTES_READONLY !== "1";

/** The port the page was opened on: the voice service accepts requests from that origin only. */
function appPort(req: NextRequest): number {
  const port = Number((req.headers.get("host") ?? "").split(":").pop());
  return Number.isInteger(port) && port > 0 && port < 65536 ? port : 7373;
}

export async function GET(req: NextRequest) {
  if (!isLocalRequest(req)) return NextResponse.json({ available: false, job: null, reason: LOCAL_ONLY_MESSAGE });
  return NextResponse.json({ available: EDITABLE && !!findClaude(), job: lessonJobView() });
}

export async function POST(req: NextRequest) {
  if (!isLocalRequest(req)) return NextResponse.json({ error: LOCAL_ONLY_MESSAGE }, { status: 403 });
  if (!EDITABLE) return NextResponse.json({ error: "Editing is disabled on this build." }, { status: 403 });
  const body = await req.json().catch(() => null);
  if (typeof body?.request !== "string") return NextResponse.json({ error: "Say what the video should teach." }, { status: 400 });
  const r = startLessonJob({ request: body.request, folder: typeof body.folder === "string" ? body.folder : "", appPort: appPort(req) });
  return r.ok ? NextResponse.json({ job: r.job }) : NextResponse.json({ error: r.error }, { status: 400 });
}

export async function DELETE(req: NextRequest) {
  if (!isLocalRequest(req)) return NextResponse.json({ error: LOCAL_ONLY_MESSAGE }, { status: 403 });
  return NextResponse.json({ stopped: stopLessonJob(), job: lessonJobView() });
}
