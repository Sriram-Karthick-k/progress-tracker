import { NextRequest, NextResponse } from "next/server";
import { claudeAsk } from "@/lib/claude/claudeAsk";
import { renderPrompt } from "@/lib/claude/promptFile";
import { findClaude } from "@/lib/claude/claudeRun";
import { LOCAL_ONLY_MESSAGE, isLocalRequest } from "@/lib/server/localOnly";
import { runTask, taskDb } from "@/lib/practice/mysqlEngine";
import { answeredSessions, getSessions } from "@/lib/practice/practice";
import { addReview, readAnswers } from "@/lib/practice/practiceAnswers";
import { QUESTION_MAX, reviewApproach, type ReviewInput } from "@/lib/practice/practiceReview";

// Claude's review of the approach in a MySQL, LLD or HLD practice task (lib/practice/practiceReview.ts).
//
// GET  /api/practice/review  -> { available }  is the claude command on this PC
// POST /api/practice/review  -> { session, q, question? }
//        reads what you have saved for that task (the page saves first), asks Claude, keeps the answer in
//        data/practice/answers-<n>.json and returns { review, reviews }. One review runs at a time.
//        The reference query and the rubric of the task are read here, on the server, and never sent to the page.

export const dynamic = "force-dynamic";

const g = ((globalThis as unknown as { __practiceReview?: { running: boolean } }).__practiceReview ??= { running: false });

export async function GET(req: NextRequest) {
  if (!isLocalRequest(req)) return NextResponse.json({ available: false, reason: LOCAL_ONLY_MESSAGE });
  return NextResponse.json({ available: !!findClaude() });
}

export async function POST(req: NextRequest) {
  if (!isLocalRequest(req)) return NextResponse.json({ error: LOCAL_ONLY_MESSAGE }, { status: 403 });
  const body = await req.json().catch(() => null);
  const n = Number(body?.session);
  const q = typeof body?.q === "string" ? body.q.trim().toUpperCase() : "";
  const question = typeof body?.question === "string" ? body.question.trim() : "";
  if (!Number.isInteger(n) || !/^Q\d{1,2}$/.test(q)) return NextResponse.json({ error: "bad request" }, { status: 400 });
  if (question.length > QUESTION_MAX) return NextResponse.json({ error: `Keep the question under ${QUESTION_MAX} characters.` }, { status: 400 });

  const session = answeredSessions(getSessions()).find((s) => s.n === n);
  const task = session?.items.find((t) => t.q.toUpperCase() === q);
  if (!session || !task) return NextResponse.json({ error: `${q} is not in a MySQL, LLD or HLD practice ${n}.` }, { status: 404 });
  if (!findClaude()) return NextResponse.json({ error: "The claude command was not found on this PC, so there is nobody to ask." }, { status: 503 });

  const saved = readAnswers(n).tasks[q];
  const draft = saved?.draft ?? "";
  const scene = saved?.scene ?? "";
  const hasWork = session.kind === "hld" ? draft.trim() !== "" || /"type"\s*:/.test(scene) : draft.trim() !== "";
  if (!hasWork) return NextResponse.json({ error: session.kind === "mysql" ? "Write a query first: there is nothing to check yet." : "Write something first: there is nothing to check yet." }, { status: 422 });

  if (g.running) return NextResponse.json({ error: "A check is already running. Wait for it to finish." }, { status: 429 });
  g.running = true;
  try {
    const base = { session: n, sessionTitle: session.title, q: task.q, title: task.title, level: task.level, statement: task.statement, question, earlier: saved?.reviews ?? [] };
    let input: ReviewInput;
    if (session.kind === "mysql") {
      const t = session.items.find((x) => x.q.toUpperCase() === q)!;
      // run the query as it stands against the data, so the review knows what it really returns (not recorded as an attempt)
      let run: NonNullable<ReviewInput["mysql"]>["run"] = null;
      try {
        const out = await runTask({ db: taskDb(n, t.q), schema: t.schema, solution: t.solution, orderMatters: t.orderMatters, sql: draft });
        if (out.engine === "ready") run = { error: out.error, message: out.verdict?.message ?? "", yours: out.result, expected: out.expected, missing: out.verdict?.missing ?? [], extra: out.verdict?.extra ?? [] };
      } catch {
        run = null; // the review goes ahead on a reading of the query alone
      }
      input = { ...base, kind: "mysql", mysql: { sql: draft, schema: t.schema, reference: t.solution, orderMatters: t.orderMatters, run } };
    } else {
      const t = session.items.find((x) => x.q.toUpperCase() === q)!;
      input = { ...base, kind: session.kind, design: { notes: draft, scene, rubric: t.rubric } };
    }

    const res = await reviewApproach(input, { ask: (prompt) => claudeAsk(prompt, { effort: "medium", maxMinutes: 5, system: renderPrompt("practice/review-system", {}) }) });
    if (!res.ok) return NextResponse.json({ error: `Claude could not give a usable answer: ${res.errors[0] ?? "no answer"}. Try again.` }, { status: 502 });
    const { at: _at, ...review } = res.value;
    void _at;
    const reviews = addReview(n, q, review);
    return NextResponse.json({ review: reviews[reviews.length - 1], reviews });
  } catch (e) {
    console.error("practice review failed:", e);
    return NextResponse.json({ error: "The check failed. Try again." }, { status: 500 });
  } finally {
    g.running = false;
  }
}
