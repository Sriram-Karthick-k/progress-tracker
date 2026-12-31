import { NextRequest, NextResponse } from "next/server";
import { deletePlan, listWeeks, readPlan, readSettings, updateTask } from "@/lib/plan/plan";
import { isDateString, mondayOf } from "@/lib/plan/planParse";
import { LOCAL_ONLY_MESSAGE, isLocalRequest } from "@/lib/server/localOnly";

// The weekly plans (content/plans/<monday>.json).
//
// GET     ?week=<monday>  -> { plan, weeks, settings }
// PATCH   { week, taskId, done?, date?, ref? }  tick a task, move it to another day, or link a practice task to its session
// DELETE  { week }        removes that week's plan (this PC only)
//
// A plan is created by /api/plan/generate (Claude); ticks and moves are the only edits made by hand.

export const dynamic = "force-dynamic";
const EDITABLE = process.env.NEXT_PUBLIC_NOTES_READONLY !== "1";

export async function GET(req: NextRequest) {
  const w = req.nextUrl.searchParams.get("week");
  const week = isDateString(w) && mondayOf(w) === w ? w : null;
  return NextResponse.json({ plan: week ? readPlan(week) : null, weeks: listWeeks(), settings: readSettings() });
}

export async function PATCH(req: NextRequest) {
  if (!EDITABLE) return NextResponse.json({ error: "Editing is disabled on this build." }, { status: 403 });
  const b = await req.json().catch(() => null);
  if (!b || !isDateString(b.week) || mondayOf(b.week) !== b.week || typeof b.taskId !== "string") return NextResponse.json({ error: "Bad request." }, { status: 400 });
  const patch: { done?: boolean; date?: string; ref?: string } = {};
  if (typeof b.done === "boolean") patch.done = b.done;
  if (b.date !== undefined) {
    if (!isDateString(b.date)) return NextResponse.json({ error: "Bad date." }, { status: 400 });
    patch.date = b.date;
  }
  if (b.ref !== undefined) {
    if (typeof b.ref !== "string") return NextResponse.json({ error: "Bad ref." }, { status: 400 });
    patch.ref = b.ref;
  }
  const r = updateTask(b.week, b.taskId, patch);
  return r.ok ? NextResponse.json({ plan: r.plan }) : NextResponse.json({ error: r.error }, { status: r.code });
}

export async function DELETE(req: NextRequest) {
  if (!isLocalRequest(req)) return NextResponse.json({ error: LOCAL_ONLY_MESSAGE }, { status: 403 });
  if (!EDITABLE) return NextResponse.json({ error: "Editing is disabled on this build." }, { status: 403 });
  const b = await req.json().catch(() => null);
  if (!b || !isDateString(b.week) || mondayOf(b.week) !== b.week) return NextResponse.json({ error: "Bad request." }, { status: 400 });
  return deletePlan(b.week) ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "No plan for that week." }, { status: 404 });
}
