import { NextRequest, NextResponse } from "next/server";
import { endSession, withElapsed } from "@/lib/english/english";
import { closePartner } from "@/lib/english/englishPartner";
import { settled, startRecap } from "@/lib/english/englishRecap";
import { englishStore } from "@/lib/english/englishStore";
import { fail, guardWrite, isObject, loopNumber } from "@/lib/interview/interviewRoute";

// /api/practice/english/{id}
//   GET                          -> the conversation (a recap that has no job behind it any more is reported as failed)
//   PATCH { action: "progress", elapsedSec }   the page's clock, now and then and when it pauses
//   PATCH { action: "end", elapsedSec? }       ends it and starts writing its recap
//   PATCH { action: "recap" }                  writes the recap again (it failed, or it was never written)
//   DELETE                       -> removes the conversation and its words

export const dynamic = "force-dynamic";

type Ctx = { params: { id: string } };

export function GET(_req: NextRequest, { params }: Ctx) {
  const id = loopNumber(params.id);
  const session = id === null ? null : englishStore.read(id);
  if (!session) return fail("There is no such conversation.", 404);
  return NextResponse.json(settled(session));
}

export async function PATCH(req: NextRequest, { params }: Ctx) {
  const blocked = guardWrite(req);
  if (blocked) return blocked;
  const id = loopNumber(params.id);
  const session = id === null ? null : englishStore.read(id);
  if (id === null || !session) return fail("There is no such conversation.", 404);
  const body: unknown = await req.json().catch(() => null);
  if (!isObject(body)) return fail("The request body must be a JSON object.", 400);
  const elapsed = typeof body.elapsedSec === "number" && Number.isFinite(body.elapsedSec) && body.elapsedSec >= 0 ? body.elapsedSec : undefined;

  switch (body.action) {
    case "progress": {
      const next = withElapsed(session, elapsed);
      if (next !== session) englishStore.write(next);
      return NextResponse.json({ ok: true });
    }
    case "end": {
      const ended = endSession(session, new Date().toISOString(), elapsed);
      englishStore.write(ended);
      closePartner(id);
      if (!session.endedAt || !session.recap) startRecap(id);
      return NextResponse.json(settled(englishStore.read(id) ?? ended));
    }
    case "recap": {
      if (!session.endedAt) return fail("The conversation is not over yet.", 409);
      startRecap(id);
      return NextResponse.json(settled(englishStore.read(id) ?? session));
    }
    default:
      return fail("Unknown action.", 400);
  }
}

export function DELETE(req: NextRequest, { params }: Ctx) {
  const blocked = guardWrite(req);
  if (blocked) return blocked;
  const id = loopNumber(params.id);
  if (id === null || !englishStore.read(id)) return fail("There is no such conversation.", 404);
  closePartner(id);
  englishStore.remove(id);
  return NextResponse.json({ ok: true });
}
