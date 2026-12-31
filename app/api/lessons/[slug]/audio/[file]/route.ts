import fs from "node:fs";
import { NextRequest, NextResponse } from "next/server";
import { LIMITS } from "@/lib/lesson/types";
import { clipPath } from "@/lib/lesson/lessonMedia";

// One voice clip of a lesson: GET /api/lessons/<id>/audio/step-03-1a2b3c4d.wav (the name comes from the media route).
// Answers byte ranges, which browsers need to seek in audio. The name carries a hash of the text, so a clip never changes.

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, { params }: { params: { slug: string; file: string } }) {
  const file = LIMITS.slugPattern.test(params.slug) ? clipPath(params.slug, params.file) : null;
  if (!file) return new NextResponse("not found", { status: 404 });

  const size = fs.statSync(file).size;
  const headers = { "Content-Type": "audio/wav", "Accept-Ranges": "bytes", "Cache-Control": "public, max-age=31536000, immutable" };
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("range") ?? "");
  if (range && (range[1] || range[2])) {
    let start = range[1] ? Number(range[1]) : size - Number(range[2]);
    const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
    start = Math.max(0, start);
    if (start > end || start >= size) return new NextResponse(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
    const body = Buffer.alloc(end - start + 1);
    const fd = fs.openSync(file, "r");
    try {
      fs.readSync(fd, body, 0, body.length, start);
    } finally {
      fs.closeSync(fd);
    }
    return new NextResponse(new Uint8Array(body), { status: 206, headers: { ...headers, "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": String(body.length) } });
  }
  return new NextResponse(new Uint8Array(fs.readFileSync(file)), { headers: { ...headers, "Content-Length": String(size) } });
}
