import { NextRequest, NextResponse } from "next/server";
import { LOCAL_ONLY_MESSAGE, isLocalRequest } from "@/lib/server/localOnly";
import { answeredSessions, getSessions } from "@/lib/practice/practice";
import { MAX_SCENE_CHARS, MAX_SQL_CHARS, MAX_TEXT_CHARS, importDrafts, saveDraft, saveWork } from "@/lib/practice/practiceAnswers";

// Where the editor of a MySQL, LLD or HLD practice session keeps your work (data/practice/answers-<n>.json, see
// lib/practice/practiceAnswers.ts). The page hands the saved work to the editor when it opens, so there is no GET.
//
// PUT  /api/practice/answers  -> MySQL: { session, q, sql }   the query as it stands now (the editor sends it a moment after you stop typing)
//                               LLD / HLD: { session, q, text, scene? }   the notes and class sketch, and for HLD the whiteboard as JSON
// POST /api/practice/answers  -> { session, legacy: { Q1: "...", ... } }   (MySQL only)
//        takes in queries an older version of the app kept in the browser: a task that already has a saved query keeps it,
//        and the reply says what is saved for every task, so the browser can drop its copy only once the file has it.
// Every Run and Submit is added to the same file by /api/practice/mysql, and every review by /api/practice/review.

export const dynamic = "force-dynamic";

function find(body: { session?: unknown; q?: unknown } | null) {
  const n = Number(body?.session);
  const q = typeof body?.q === "string" ? body.q.trim() : "";
  return { n, q };
}

function session(n: number) {
  return Number.isInteger(n) ? answeredSessions(getSessions()).find((s) => s.n === n) : undefined;
}

export async function PUT(req: NextRequest) {
  if (!isLocalRequest(req)) return NextResponse.json({ error: LOCAL_ONLY_MESSAGE }, { status: 403 });
  const body = await req.json().catch(() => null);
  const { n, q } = find(body);
  if (!/^Q\d{1,2}$/i.test(q)) return NextResponse.json({ error: "bad request" }, { status: 400 });
  const s = session(n);
  if (!s || !s.items.some((t) => t.q.toUpperCase() === q.toUpperCase())) return NextResponse.json({ error: `${q} is not in practice ${n}.` }, { status: 404 });

  try {
    if (s.kind === "mysql") {
      const sql = typeof body?.sql === "string" ? body.sql : null;
      if (sql === null) return NextResponse.json({ error: "bad request" }, { status: 400 });
      if (sql.length > MAX_SQL_CHARS) return NextResponse.json({ error: "That query is far too long." }, { status: 400 });
      saveDraft(n, q, sql);
    } else {
      const text = typeof body?.text === "string" ? body.text : null;
      const scene = body?.scene === undefined ? undefined : typeof body.scene === "string" ? body.scene : null;
      if (text === null || scene === null) return NextResponse.json({ error: "bad request" }, { status: 400 });
      if (text.length > MAX_TEXT_CHARS) return NextResponse.json({ error: "Those notes are far too long." }, { status: 400 });
      if (scene !== undefined && scene.length > MAX_SCENE_CHARS) return NextResponse.json({ error: "That whiteboard is too big to keep." }, { status: 400 });
      saveWork(n, q, { text, scene });
    }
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
  if (!s || s.kind !== "mysql") return NextResponse.json({ error: `No MySQL practice ${n}.` }, { status: 404 });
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
