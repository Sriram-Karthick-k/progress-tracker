import { NextRequest, NextResponse } from "next/server";
import { deleteLesson } from "@/lib/lesson/lessonDelete";
import { LOCAL_ONLY_MESSAGE, isLocalRequest } from "@/lib/server/localOnly";

// DELETE /api/lessons/<id> deletes the video (the lesson file) and its saved voice-over.

export const dynamic = "force-dynamic";
const EDITABLE = process.env.NEXT_PUBLIC_NOTES_READONLY !== "1";

export async function DELETE(req: NextRequest, { params }: { params: { slug: string } }) {
  if (!isLocalRequest(req)) return NextResponse.json({ error: LOCAL_ONLY_MESSAGE }, { status: 403 });
  if (!EDITABLE) return NextResponse.json({ error: "Editing is disabled on this build." }, { status: 403 });
  const r = deleteLesson(params.slug);
  return r.ok ? NextResponse.json({ slug: r.slug, folder: r.folder }) : NextResponse.json({ error: r.error }, { status: r.error === "There is no such video." ? 404 : 400 });
}
