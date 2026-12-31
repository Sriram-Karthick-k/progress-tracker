import { NextRequest, NextResponse } from "next/server";
import { findClaude } from "@/lib/claude/claudeRun";
import { cleanSettings, readSettings } from "@/lib/plan/plan";
import { planJobView, resolveWeek, startPlanJob, stopPlanJob } from "@/lib/plan/planJob";
import { LOCAL_ONLY_MESSAGE, isLocalRequest } from "@/lib/server/localOnly";

// Planning a week by running the user's `claude` CLI (lib/plan/planJob.ts).
//
// GET     -> { available, job, settings }  is the CLI there, the current or last job, and the last goal form
// POST    -> { week: "this" | "next" | <monday>, hoursPerDay, weekdaysOff: [0..6], focus }  starts a job (one at a time)
// DELETE  -> stops the running job

export const dynamic = "force-dynamic";
const EDITABLE = process.env.NEXT_PUBLIC_NOTES_READONLY !== "1";

export async function GET(req: NextRequest) {
  if (!isLocalRequest(req)) return NextResponse.json({ available: false, job: null, settings: readSettings(), reason: LOCAL_ONLY_MESSAGE });
  return NextResponse.json({ available: EDITABLE && !!findClaude(), job: planJobView(), settings: readSettings() });
}

export async function POST(req: NextRequest) {
  if (!isLocalRequest(req)) return NextResponse.json({ error: LOCAL_ONLY_MESSAGE }, { status: 403 });
  if (!EDITABLE) return NextResponse.json({ error: "Editing is disabled on this build." }, { status: 403 });
  const body = await req.json().catch(() => null);
  const week = resolveWeek(body?.week);
  const settings = cleanSettings(body);
  if (!week) return NextResponse.json({ error: "Pick this week, next week or a Monday within the next four weeks." }, { status: 400 });
  if (!settings) return NextResponse.json({ error: "Hours a day must be 0.5 to 10, at least one day must stay free to study, and the focus is at most 300 characters." }, { status: 400 });
  const r = startPlanJob({ week, hoursPerDay: settings.hoursPerDay, weekdaysOff: settings.weekdaysOff, focus: settings.focus });
  return r.ok ? NextResponse.json({ job: r.job }) : NextResponse.json({ error: r.error }, { status: 400 });
}

export async function DELETE(req: NextRequest) {
  if (!isLocalRequest(req)) return NextResponse.json({ error: LOCAL_ONLY_MESSAGE }, { status: 403 });
  return NextResponse.json({ stopped: stopPlanJob(), job: planJobView() });
}
