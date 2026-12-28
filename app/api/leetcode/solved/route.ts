import { NextRequest, NextResponse } from "next/server";
import { parseSolvedPaste } from "@/lib/leetcodeImport";
import { addSolved, ledgerSummary } from "@/lib/leetcodeSolved";
import { LOCAL_ONLY_MESSAGE, isLocalRequest } from "@/lib/localOnly";

// GET  /api/leetcode/solved  -> the solved ledger in numbers: { total, updated, byHow }
// POST /api/leetcode/solved  -> { text } the list pasted into the Import panel (see lib/leetcodeImport.ts); every solved problem
//                               in it is added to the ledger (data/leetcode-solved.json), which the practice draw never picks from.
//
// The app never sees your LeetCode login: the list is read in your own browser tab and only problem numbers arrive here.

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ ok: true, ...ledgerSummary() });
}

export async function POST(req: NextRequest) {
  if (!isLocalRequest(req)) return NextResponse.json({ ok: false, error: LOCAL_ONLY_MESSAGE }, { status: 403 });
  const body = await req.json().catch(() => null);
  if (typeof body?.text !== "string" || body.text.length > 2_000_000) return NextResponse.json({ ok: false, error: "Paste the list first." }, { status: 400 });
  const parsed = parseSolvedPaste(body.text);
  if (!parsed.ok) return NextResponse.json({ ok: false, error: parsed.error }, { status: 422 });
  const { added } = addSolved(parsed.solved, "import");
  return NextResponse.json({ ok: true, found: parsed.solved.length, added, ...ledgerSummary() });
}
