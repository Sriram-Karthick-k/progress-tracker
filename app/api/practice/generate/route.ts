import { NextRequest, NextResponse } from "next/server";
import { findClaude, jobView, startJob, stopJob, type JobTrack } from "@/lib/claude/claudeJob";
import { LOCAL_ONLY_MESSAGE, isLocalRequest } from "@/lib/server/localOnly";
import { loadPrompt } from "@/lib/claude/promptFile";
import type { Ceiling } from "@/lib/practice/practiceParse";

// Creating a practice session by running the user's `claude` CLI (lib/claude/claudeJob.ts).
//
// GET     -> { available, job, chatPrompt }  is the CLI there, the current or last job, and the prompt in content/prompts/practice/chat.md (the words to paste into Claude Code; the page fills it in)
// POST    -> { track: "dsa" | "mysql" | "lld" | "hld", count, timeBoxMinutes?, difficulty?: "easy" | "medium" | "hard" }  starts a job (one at a time)
// DELETE  -> stops the running job

export const dynamic = "force-dynamic";
const EDITABLE = process.env.NEXT_PUBLIC_NOTES_READONLY !== "1";

/** The paste-into-Claude-Code prompt as a text file you can edit, or null when the file is missing. */
function chatPrompt(): string | null {
  try {
    return loadPrompt("practice/chat");
  } catch {
    return null;
  }
}

export async function GET(req: NextRequest) {
  if (!isLocalRequest(req)) return NextResponse.json({ available: false, job: null, reason: LOCAL_ONLY_MESSAGE, chatPrompt: chatPrompt() });
  return NextResponse.json({ available: EDITABLE && !!findClaude(), job: jobView(), chatPrompt: chatPrompt() });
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
