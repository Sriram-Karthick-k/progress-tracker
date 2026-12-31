import { NextRequest, NextResponse } from "next/server";
import { store } from "@/lib/interview/interview";
import { noteFolder, reportNote, writeReportNote } from "@/lib/interview/interviewNote";
import { fail, guardWrite, loopNumber } from "@/lib/interview/interviewRoute";

// POST /api/interview/{n}/note -> writes this interview's Notebook folder (content/notes/interviews/interview-<NNN>/: the
//                                 report and a file per round with the question and what was made) even when the setting
//                                 "save to Notebook" is off, because a person asked. Used for an interview made before the
//                                 folders existed, or one whose notes were never written. 409 until the report exists.
// Answers { href } with the Notebook address of the report note. Local only, like every write.

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest, { params }: { params: { n: string } }) {
  const blocked = guardWrite(req);
  if (blocked) return blocked;
  const n = loopNumber(params.n);
  const loop = n === null ? null : store.readLoop(n);
  if (n === null || !loop) return fail("There is no such interview.", 404);
  if (!reportNote(loop, { force: true })) return fail("This interview has no report yet, so there is nothing to save.", 409);
  try {
    writeReportNote(loop, undefined, { force: true });
  } catch (e) {
    return fail(`The notes could not be written: ${(e as Error).message}`, 500);
  }
  return NextResponse.json({ href: `/notebook/interviews/${noteFolder(n)}/report` });
}
