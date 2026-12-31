import { NextRequest, NextResponse } from "next/server";
import { parseEnglishConfirm, recordPartner } from "@/lib/english/english";
import { englishStore } from "@/lib/english/englishStore";
import { fail, guardWrite, loopNumber } from "@/lib/interview/interviewRoute";

// POST /api/practice/english/{id}/turn/confirm
//   Body: { round: 0, turn, spoken, t0, t1, bargeIn, words?: [{ word, meaning, example }] }
//   Writes the partner's turn with the words that were really heard (cut short when I talked over it), and keeps the words it
//   taught that are in those words, once each. Confirming the same reply again changes nothing.

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const blocked = guardWrite(req);
  if (blocked) return blocked;
  const id = loopNumber(params.id);
  const session = id === null ? null : englishStore.read(id);
  if (id === null || !session) return fail("There is no such conversation.", 404);

  const parsed = parseEnglishConfirm(await req.json().catch(() => null));
  if (!parsed.ok) return fail(parsed.error, parsed.status ?? 400);

  const recorded = recordPartner(session, parsed.value);
  if (!recorded.ok) return fail(recorded.refusal, 409);
  if (!recorded.value.duplicate) englishStore.write(recorded.value.session);
  return NextResponse.json({ ok: true, duplicate: recorded.value.duplicate });
}
