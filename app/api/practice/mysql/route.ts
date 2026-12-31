import { NextRequest, NextResponse } from "next/server";
import { LOCAL_ONLY_MESSAGE, isLocalRequest } from "@/lib/server/localOnly";
import { capGrid, engineStatus, expectedFor, previewTables, runTask, startEngine, taskDb } from "@/lib/practice/mysqlEngine";
import { getSessions, sqlSessions, updateRow } from "@/lib/practice/practice";
import { MAX_SQL_CHARS, recordAttempt } from "@/lib/practice/practiceAnswers";

// The MySQL engine for MySQL practice sessions (lib/practice/mysqlEngine.ts: a mysql:8.4 container driven through docker).
//
// GET  /api/practice/mysql  -> { state, detail }: is Docker there, is the container running
// POST /api/practice/mysql  -> { action, session, q, sql? }
//        start    create or start the container (returns at once; poll GET until state is "ready")
//        preview  the tables of a task with their first rows, and the expected output (so it can be read before any run)
//        run      run your query and compare it with the expected output (the status in the note is not touched)
//        submit   the same, then record it: correct -> Solved, wrong -> In progress
//      Every run and submit that reached MySQL is also added to data/practice/answers-<n>.json (lib/practice/practiceAnswers.ts).

export const dynamic = "force-dynamic";
const EDITABLE = process.env.NEXT_PUBLIC_NOTES_READONLY !== "1";
const MAX_SQL = MAX_SQL_CHARS;

export async function GET(req: NextRequest) {
  if (!isLocalRequest(req)) return NextResponse.json({ state: "engine-off", detail: LOCAL_ONLY_MESSAGE });
  return NextResponse.json(await engineStatus());
}

export async function POST(req: NextRequest) {
  if (!isLocalRequest(req)) return NextResponse.json({ error: LOCAL_ONLY_MESSAGE }, { status: 403 });
  const body = await req.json().catch(() => null);
  const action = body?.action;

  if (action === "start") return NextResponse.json(await startEngine());

  const n = Number(body?.session);
  const q = typeof body?.q === "string" ? body.q.trim() : "";
  if (!["preview", "run", "submit"].includes(action) || !Number.isInteger(n) || !/^Q\d{1,2}$/i.test(q)) return NextResponse.json({ error: "bad request" }, { status: 400 });

  const session = sqlSessions(getSessions()).find((s) => s.n === n);
  const task = session?.items.find((t) => t.q.toUpperCase() === q.toUpperCase());
  if (!session || !task) return NextResponse.json({ error: `${q} is not in a MySQL practice ${n}.` }, { status: 404 });
  if (!task.schema.trim() || !task.solution.trim()) return NextResponse.json({ error: "This task has no tables or no reference query in its note." }, { status: 422 });
  const db = taskDb(n, task.q);

  if (action === "preview") {
    const r = await previewTables(db, task.schema);
    if ("error" in r) return NextResponse.json({ error: r.error }, { status: 200 });
    // the expected rows are the reference query's output: the query itself never leaves the server
    const exp = await expectedFor(db, task.schema, task.solution);
    return NextResponse.json({ ...r, expected: "grid" in exp ? capGrid(exp.grid) : null });
  }

  const sql = typeof body?.sql === "string" ? body.sql : "";
  if (sql.length > MAX_SQL) return NextResponse.json({ error: "That query is far too long." }, { status: 400 });
  let out: Awaited<ReturnType<typeof runTask>>;
  try {
    out = await runTask({ db, schema: task.schema, solution: task.solution, orderMatters: task.orderMatters, sql });
  } catch (e) {
    console.error("practice mysql: the check failed:", e); // a bug here must not look like "could not reach the app"
    return NextResponse.json({ error: "The check itself failed, so your query was not judged. Run it again; if it keeps failing, this task needs a look." }, { status: 500 });
  }

  // keep the attempt (a run while MySQL was down says nothing about the query, so it is not an attempt)
  if (out.engine === "ready" && sql.trim() && (out.verdict || out.error)) {
    try {
      recordAttempt(n, task.q, { action, sql, ok: out.verdict?.ok ?? null, message: out.verdict?.message ?? "", error: out.error, ms: out.ms });
    } catch (e) {
      console.error("practice answers: could not record the attempt:", e); // the result below is still right
    }
  }

  let status: string | undefined;
  if (action === "submit" && EDITABLE && out.verdict) {
    if (out.verdict.ok && task.status !== "Solved") status = "Solved";
    else if (!out.verdict.ok && task.status === "Not started") status = "In progress";
    if (status) {
      const r = updateRow(n, task.q, { status: status as "Solved" | "In progress" });
      if (!r.ok) status = undefined;
    }
  }
  return NextResponse.json({ ...out, status });
}
