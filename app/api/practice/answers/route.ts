import { NextRequest, NextResponse } from "next/server";
import { LOCAL_ONLY_MESSAGE, isLocalRequest } from "@/lib/localOnly";
import { getSessions, sqlSessions } from "@/lib/practice";
import { MAX_SQL_CHARS, importDrafts, saveDraft } from "@/lib/practiceAnswers";

// Where the editor of a MySQL practice session keeps your query (data/practice/answers-<n>.json, see lib/practiceAnswers.ts).
// The page hands the saved queries to the editor when it opens, so there is no GET.
//
// PUT  /api/practice/answers  -> { session, q, sql }   the query as it stands now (the editor sends it a moment after you stop typing)
// POST /api/practice/answers  -> { session, legacy: { Q1: "...", ... } }
//        takes in queries an older version of the app kept in the browser: a task that already has a saved query keeps it,
//        and the reply says what is saved for every task, so the browser can drop its copy only once the file has it.
// Every Run and Submit is added to the same file by /api/practice/mysql.

export const dynamic = "force-dynamic";

function find(body: { session?: unknown; q?: unknown } | null) {
  const n = Number(body?.session);
  const q = typeof body?.q === "string" ? body.q.trim() : "";
  return { n, q };
}

function session(n: number) {
  return Number.isInteger(n) ? sqlSessions(getSessions()).find((s) => s.n === n) : undefined;
}

export async function PUT(req: NextRequest) {
  if (!isLocalRequest(req)) return NextResponse.json({ error: LOCAL_ONLY_MESSAGE }, { status: 403 });
  const body = await req.json().catch(() => null);
  const { n, q } = find(body);
  const sql = typeof body?.sql === "string" ? body.sql : null;
  if (sql === null || !/^Q\d{1,2}$/i.test(q)) return NextResponse.json({ error: "bad request" }, { status: 400 });
  if (sql.length > MAX_SQL_CHARS) return NextResponse.json({ error: "That query is far too long." }, { status: 400 });
  const s = session(n);
  if (!s || !s.items.some((t) => t.q.toUpperCase() === q.toUpperCase())) return NextResponse.json({ error: `${q} is not in a MySQL practice ${n}.` }, { status: 404 });
  try {
    saveDraft(n, q, sql);
  } catch (e) {
    return NextResponse.json({ error: `Could not write the answers file: ${String(e)}` }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}

export async function POST(req: NextRequest) {
  if (!isLocalRequest(req)) return NextResponse.json({ error: LOCAL_ONLY_MESSAGE }, { status: 403 });
  const body = await req.json().catch(() => null);
  const n = Number(body?.session);
  const s = session(n);
  if (!s) return NextResponse.json({ error: `No MySQL practice ${n}.` }, { status: 404 });
  const legacy: Record<string, string> = {};
  if (body?.legacy && typeof body.legacy === "object") {
    for (const [q, sql] of Object.entries(body.legacy as Record<string, unknown>)) {
      if (typeof sql === "string" && sql.length <= MAX_SQL_CHARS && s.items.some((t) => t.q.toUpperCase() === q.toUpperCase())) legacy[q.toUpperCase()] = sql;
    }
  }
  try {
    return NextResponse.json({ drafts: importDrafts(n, legacy) });
  } catch (e) {
    return NextResponse.json({ error: `Could not write the answers file: ${String(e)}` }, { status: 500 });
  }
}
