import { NextRequest, NextResponse } from "next/server";
import { deleteFolder } from "@/lib/lesson/lessonDelete";
import { createFolder } from "@/lib/lesson/lessons";
import { LOCAL_ONLY_MESSAGE, isLocalRequest } from "@/lib/server/localOnly";

// POST   { parent, name }  makes the folder `name` inside `parent` ("" is the top of the lessons). One level at a time.
// DELETE  { path }          deletes the folder, the videos in it with their saved voice-overs, and the folders inside it.

export const dynamic = "force-dynamic";
const EDITABLE = process.env.NEXT_PUBLIC_NOTES_READONLY !== "1";

export async function POST(req: NextRequest) {
  if (!isLocalRequest(req)) return NextResponse.json({ error: LOCAL_ONLY_MESSAGE }, { status: 403 });
  if (!EDITABLE) return NextResponse.json({ error: "Editing is disabled on this build." }, { status: 403 });
  const body = await req.json().catch(() => null);
  if (typeof body?.name !== "string") return NextResponse.json({ error: "Give the folder a name." }, { status: 400 });
  const r = createFolder(typeof body.parent === "string" ? body.parent : "", body.name);
  return r.ok ? NextResponse.json({ path: r.path }) : NextResponse.json({ error: r.error }, { status: 400 });
}

export async function DELETE(req: NextRequest) {
  if (!isLocalRequest(req)) return NextResponse.json({ error: LOCAL_ONLY_MESSAGE }, { status: 403 });
  if (!EDITABLE) return NextResponse.json({ error: "Editing is disabled on this build." }, { status: 403 });
  const body = await req.json().catch(() => null);
  if (typeof body?.path !== "string") return NextResponse.json({ error: "Which folder?" }, { status: 400 });
  const r = deleteFolder(body.path);
  return r.ok ? NextResponse.json({ path: r.path, lessons: r.lessons }) : NextResponse.json({ error: r.error }, { status: 400 });
}
