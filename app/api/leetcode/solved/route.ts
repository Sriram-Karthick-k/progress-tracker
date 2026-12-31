import { NextRequest, NextResponse } from "next/server";
import { parseSolvedPaste } from "@/lib/problems/leetcodeImport";
import { addSolved, handoverList, ledgerSummary, markTracked } from "@/lib/problems/leetcodeSolved";
import { LOCAL_ONLY_MESSAGE, isLocalRequest } from "@/lib/server/localOnly";

// GET  /api/leetcode/solved  -> the solved ledger in numbers: { total, updated, byHow }; with ?handover=1 also every number with the
//                               time it was first handed to the tracker, 0 if never (components/problems/solvedTracker.ts works out the rest)
// POST /api/leetcode/solved  -> { text } the list pasted into the Import panel (see lib/problems/leetcodeImport.ts); every solved problem
//                               in it is added to the ledger (data/leetcode-solved.json), which the practice draw never picks from.
// POST /api/leetcode/solved  -> { tracked: number[] } these problems were handed to the tracker now (kept from the first time)
//
// The app never sees your LeetCode login: the list is read in your own browser tab and only problem numbers arrive here.

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  return NextResponse.json({ ok: true, ...ledgerSummary(), ...(req.nextUrl.searchParams.get("handover") === "1" ? { handover: handoverList() } : {}) });
}

export async function POST(req: NextRequest) {
  if (!isLocalRequest(req)) return NextResponse.json({ ok: false, error: LOCAL_ONLY_MESSAGE }, { status: 403 });
  const body = await req.json().catch(() => null);
  if (Array.isArray(body?.tracked)) {
    const numbers = (body.tracked as unknown[]).filter((n): n is number => Number.isInteger(n));
    return NextResponse.json({ ok: true, changed: markTracked(numbers) });
  }
  if (typeof body?.text !== "string" || body.text.length > 2_000_000) return NextResponse.json({ ok: false, error: "Paste the list first." }, { status: 400 });
  const parsed = parseSolvedPaste(body.text);
  if (!parsed.ok) return NextResponse.json({ ok: false, error: parsed.error }, { status: 422 });
  const { added } = addSolved(parsed.solved, "import");
  return NextResponse.json({ ok: true, found: parsed.solved.length, added, ...ledgerSummary() });
}
