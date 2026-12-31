import { NextRequest, NextResponse } from "next/server";
import { parseCreate, summarize } from "@/lib/english/english";
import { englishStore } from "@/lib/english/englishStore";
import { fail, guardWrite } from "@/lib/interview/interviewRoute";

// /api/practice/english
//   GET   -> { sessions: EnglishSummary[], words: KnownWord[] }   every conversation, newest first, and every word taught
//   POST  { topic? } -> { id }                                     a new conversation (the page then opens it)
// English practice is an open conversation with a partner that teaches words (lib/english/english.ts). Nothing is scored.

export const dynamic = "force-dynamic";

export function GET() {
  return NextResponse.json({ sessions: englishStore.list().map(summarize), words: englishStore.words() });
}

export async function POST(req: NextRequest) {
  const blocked = guardWrite(req);
  if (blocked) return blocked;
  const parsed = parseCreate(await req.json().catch(() => null));
  if (!parsed.ok) return fail(parsed.error, parsed.status ?? 400);
  // a conversation that was opened and never used is not kept: it would only sit in the list as "carry on"
  for (const s of englishStore.list()) if (!s.endedAt && s.turns.length === 0) englishStore.remove(s.id);
  const session = englishStore.create(parsed.value.topic, new Date().toISOString());
  return NextResponse.json({ id: session.id });
}
