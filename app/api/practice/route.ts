import { NextRequest, NextResponse } from "next/server";
import { LOCAL_ONLY_MESSAGE, isLocalRequest } from "@/lib/server/localOnly";
import { dropSessionDatabases } from "@/lib/practice/mysqlEngine";
import { blindProblems, deleteSession, getSessions, markCompleted, practiceExtras, practiceMembership, swapProblem, updateRow } from "@/lib/practice/practice";
import { deleteAnswers } from "@/lib/practice/practiceAnswers";
import { PRACTICE_STATUSES, publicSession, type PracticeStatus } from "@/lib/practice/practiceParse";

// GET  /api/practice  -> the DSA problems missing from the Problems list, which sessions each problem
//                        is in, and which are still blind (the Problems page merges these in and hides
//                        the pattern of a blind problem).
// POST /api/practice  -> { session, q, status?, start? } writes the Status (and Start date/time) cell of
//                        one row in that session's note (content/notes/practice/). The note is the one
//                        source of truth; see updateRow in lib/practice/practice.ts.
// POST /api/practice  -> { session, completed: boolean } marks the whole session completed, or reopens it
//                        (rows untouched; see markCompleted).
// POST /api/practice  -> { session, q, swap: true } "I have already solved this one": the problem goes into the solved
//                        ledger and the row gets another problem of the same level (see swapProblem).

export const dynamic = "force-dynamic";
const EDITABLE = process.env.NEXT_PUBLIC_NOTES_READONLY !== "1";

export async function GET() {
  const sessions = getSessions();
  return NextResponse.json({ extras: practiceExtras(sessions), membership: practiceMembership(sessions), blind: blindProblems(sessions) });
}

// DELETE /api/practice -> { session } removes that session's note (and a MySQL session's databases, and the saved answers of any kind but DSA)
export async function DELETE(req: NextRequest) {
  if (!isLocalRequest(req)) return NextResponse.json({ error: LOCAL_ONLY_MESSAGE }, { status: 403 });
  if (!EDITABLE) return NextResponse.json({ error: "Editing is disabled on this build." }, { status: 403 });
  const body = await req.json().catch(() => null);
  const n = Number(body?.session);
  if (!Number.isInteger(n)) return NextResponse.json({ error: "bad request" }, { status: 400 });
  const r = deleteSession(n);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.code });
  if (r.session.kind === "mysql") await dropSessionDatabases(n).catch(() => {});
  if (r.session.kind !== "dsa") {
    try {
      deleteAnswers(n); // a new session may later reuse this number: it must not inherit these answers
    } catch {
      /* nothing to remove */
    }
  }
  return NextResponse.json({ ok: true });
}

export async function POST(req: NextRequest) {
  if (!EDITABLE) return NextResponse.json({ error: "Editing is disabled on this build." }, { status: 403 });
  const body = await req.json().catch(() => null);
  const n = Number(body?.session);
  if (typeof body?.completed === "boolean") {
    if (!Number.isInteger(n)) return NextResponse.json({ error: "bad request" }, { status: 400 });
    const r = markCompleted(n, body.completed);
    if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.code });
    return NextResponse.json({ ok: true, session: publicSession(r.session) });
  }
  const q = typeof body?.q === "string" ? body.q.trim() : "";
  const status = body?.status as PracticeStatus | undefined;
  if (!Number.isInteger(n) || !/^Q\d{1,2}$/i.test(q)) return NextResponse.json({ error: "bad request" }, { status: 400 });
  if (status !== undefined && !PRACTICE_STATUSES.includes(status)) return NextResponse.json({ error: "unknown status" }, { status: 400 });

  if (body?.swap === true) {
    const s = swapProblem(n, q);
    if (!s.ok) return NextResponse.json({ error: s.error }, { status: s.code });
    return NextResponse.json({ ok: true, session: publicSession(s.session), swapped: s.swapped });
  }

  const r = updateRow(n, q, { status, start: body?.start === true });
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.code });
  return NextResponse.json({ ok: true, session: publicSession(r.session) });
}
