import { NextRequest, NextResponse } from "next/server";
import fs from "node:fs";
import path from "node:path";
import { CONTEST_DIR, blindProblems, contestExtras, contestMembership, getContests } from "@/lib/contests";
import { CONTEST_STATUSES, parseContest, setProblemCells, type ContestStatus } from "@/lib/contestParse";

// GET  /api/contests  -> every contest, the contest problems missing from the Problems list, and
//                        which contests each problem is in, and which are still blind (the Problems
//                        page merges these in and hides the pattern of a blind problem).
// POST /api/contests  -> { contest, q, status?, start? } writes the Status (and Start date/time)
//                        cell of one problem row in that contest's note (content/notes/contest/).
//                        The note is the one source of truth. The folder is locked for the
//                        Notebook's own editor (that goes through /api/notes); this endpoint is
//                        the supported way to change a contest's status, so it does not check the lock.

export const dynamic = "force-dynamic";
const EDITABLE = process.env.NEXT_PUBLIC_NOTES_READONLY !== "1";

export async function GET() {
  const contests = getContests();
  return NextResponse.json({ contests, extras: contestExtras(contests), membership: contestMembership(contests), blind: blindProblems(contests) });
}

export async function POST(req: NextRequest) {
  if (!EDITABLE) return NextResponse.json({ error: "Editing is disabled on this build." }, { status: 403 });
  const body = await req.json().catch(() => null);
  const n = Number(body?.contest);
  const q = typeof body?.q === "string" ? body.q.trim() : "";
  const status = body?.status as ContestStatus | undefined;
  if (!Number.isInteger(n) || !/^Q\d{1,2}$/i.test(q)) return NextResponse.json({ error: "bad request" }, { status: 400 });
  if (status !== undefined && !CONTEST_STATUSES.includes(status)) return NextResponse.json({ error: "unknown status" }, { status: 400 });

  const contest = getContests().find((c) => c.n === n);
  if (!contest) return NextResponse.json({ error: `Contest ${n} not found.` }, { status: 404 });

  const file = path.join(CONTEST_DIR, contest.file);
  const md = fs.readFileSync(file, "utf8");
  const now = new Date();
  const problem = contest.problems.find((p) => p.q.toUpperCase() === q.toUpperCase());
  if (!problem) return NextResponse.json({ error: `${q} is not in Contest ${n}.` }, { status: 404 });

  const patch: { status?: ContestStatus; startDate?: string; startTime?: string } = {};
  if (status) patch.status = status;
  // starting (or moving to In progress) stamps the start date and time once, as you used to by hand
  if (body?.start === true || status === "In progress") {
    if (!problem.startDate) patch.startDate = now.toLocaleDateString("en-CA");
    if (!problem.startTime) patch.startTime = now.toTimeString().slice(0, 5);
    if (!status && problem.status === "Not started") patch.status = "In progress";
  }
  if (status === "Not started") {
    patch.startDate = "";
    patch.startTime = "";
  }
  const next = setProblemCells(md, problem.q, patch);
  if (next === null) return NextResponse.json({ error: "The problem table in the contest note has no matching row or column." }, { status: 422 });

  try {
    const tmp = file + ".tmp";
    try {
      fs.writeFileSync(tmp, next, "utf8"); // write then rename, so the live note never shows half a file
      fs.renameSync(tmp, file);
    } catch {
      fs.rmSync(tmp, { force: true });
      fs.writeFileSync(file, next, "utf8");
    }
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
  return NextResponse.json({ ok: true, contest: parseContest(contest.file, next) });
}
