import { NextRequest, NextResponse } from "next/server";
import { LOCAL_ONLY_MESSAGE, isLocalRequest } from "@/lib/server/localOnly";
import { getLesson } from "@/lib/lesson/lessons";
import { mediaStatus, startBuild } from "@/lib/lesson/lessonMedia";

// The voice-over of a lesson (lib/lesson/lessonMedia.ts).
//
// GET  /api/lessons/<id>/media -> { state: "missing" | "building" | "ready" | "error", done, total, error?, steps }
//        `steps` has, for every step made so far, { file, durationSec, words } (the clip is /api/lessons/<id>/audio/<file>).
// POST /api/lessons/<id>/media -> starts making what is missing (the voice engine is on this PC, so only from this PC)
//        and answers like GET; safe to repeat.

export const dynamic = "force-dynamic";

/** The port the page was opened on: the voice service accepts requests from that origin only. */
function appPort(req: NextRequest): number {
  const port = Number((req.headers.get("host") ?? "").split(":").pop());
  return Number.isInteger(port) && port > 0 && port < 65536 ? port : 7373;
}

export async function GET(_req: NextRequest, { params }: { params: { slug: string } }) {
  const entry = getLesson(params.slug);
  if (!entry?.lesson) return NextResponse.json({ error: "no such lesson" }, { status: 404 });
  return NextResponse.json(mediaStatus(params.slug, entry.lesson));
}

export async function POST(req: NextRequest, { params }: { params: { slug: string } }) {
  if (!isLocalRequest(req)) return NextResponse.json({ error: LOCAL_ONLY_MESSAGE }, { status: 403 });
  const entry = getLesson(params.slug);
  if (!entry?.lesson) return NextResponse.json({ error: "no such lesson" }, { status: 404 });
  return NextResponse.json(startBuild(params.slug, entry.lesson, appPort(req)));
}
