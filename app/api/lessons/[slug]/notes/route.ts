import { NextRequest, NextResponse } from "next/server";
import { findClaude } from "@/lib/claudeRun";
import { LOCAL_ONLY_MESSAGE, isLocalRequest } from "@/lib/localOnly";
import { readNotes } from "@/lib/lessonNotes";
import { notesJobView, startNotesJob, stopNotesJob } from "@/lib/lessonNotesJob";

// The notes of one video (lib/lessonNotes.ts): the README under the video, with diagrams. Claude writes it.
//
// GET     -> { available, has, job }  is the claude command there, does the video have notes, and the current or last job for it
// POST    -> starts writing the notes (again, when there are some already). One job at a time.
// DELETE  -> stops the running job

export const dynamic = "force-dynamic";
const EDITABLE = process.env.NEXT_PUBLIC_NOTES_READONLY !== "1";

export async function GET(req: NextRequest, { params }: { params: { slug: string } }) {
  if (!isLocalRequest(req)) return NextResponse.json({ available: false, has: readNotes(params.slug) !== null, job: null });
  return NextResponse.json({ available: EDITABLE && !!findClaude(), has: readNotes(params.slug) !== null, job: notesJobView(params.slug) });
}

export async function POST(req: NextRequest, { params }: { params: { slug: string } }) {
  if (!isLocalRequest(req)) return NextResponse.json({ error: LOCAL_ONLY_MESSAGE }, { status: 403 });
  if (!EDITABLE) return NextResponse.json({ error: "Editing is disabled on this build." }, { status: 403 });
  const r = startNotesJob(params.slug);
  return r.ok ? NextResponse.json({ job: r.job }) : NextResponse.json({ error: r.error }, { status: 400 });
}

export async function DELETE(req: NextRequest, { params }: { params: { slug: string } }) {
  if (!isLocalRequest(req)) return NextResponse.json({ error: LOCAL_ONLY_MESSAGE }, { status: 403 });
  return NextResponse.json({ stopped: stopNotesJob(params.slug), job: notesJobView(params.slug) });
}
