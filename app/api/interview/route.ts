import { NextRequest, NextResponse } from "next/server";
import { claudeAsk } from "@/lib/claude/claudeAsk";
import { renderPrompt } from "@/lib/claude/promptFile";
import { MODEL } from "@/lib/claude/claudeRun";
import { store, summarize } from "@/lib/interview/interview";
import { parseBuild } from "@/lib/interview/interviewBuild";
import { createRounds } from "@/lib/interview/interviewCreate";
import { progressGetter, recentDesignRefs, recentDesignTitles, recentProblemIds } from "@/lib/interview/interviewPick";
import { fail, guardWrite } from "@/lib/interview/interviewRoute";
import type { LoopSettings } from "@/lib/interview/interviewTypes";
import { voiceStatus } from "@/lib/voice/voiceEngine";

// GET  /api/interview -> { loops: LoopSummary[], profile, settings }   (also for a phone: it only reads history)
// POST /api/interview -> creates a loop in the draft state and answers 201 { n, status }.
//   { preset?: "auto" | "full" | "dsa" | "design" | "custom", job?: { description, company?, summary?, level?, skills? }, rounds?: [{ type, timeBoxMin?, ceiling?, topic?: { kind: "auto" | "problem" | "resource" | "free", ref?, title? } }],
//     settings?: { persona?, ceiling? } }
//   An "auto" interview comes from a job description (see POST /api/interview/plan): `job` and `rounds` are both required.
//   The server picks the topics and writes the hidden notes of each interviewer; the browser never sees them. The
//   question of an LLD or HLD round is written by Claude (a few seconds), so this call can take a little while.

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ loops: store.listLoops().map(summarize), profile: store.readProfile(), settings: store.readSettings() });
}

export async function POST(req: NextRequest) {
  const blocked = guardWrite(req);
  if (blocked) return blocked;
  const parsed = parseBuild(await req.json().catch(() => null));
  if (!parsed.ok) return fail(parsed.error, parsed.status ?? 400);
  const request = parsed.value;

  // The loop starts from the saved defaults; the request may change the persona and the difficulty ceiling.
  const settings: LoopSettings = { ...store.readSettings(), ...request.settings };

  const made = await createRounds(request, {
    get: progressGetter(),
    profile: store.readProfile(),
    settings,
    job: request.job,
    avoid: [...recentProblemIds(store), ...recentDesignTitles(store), ...recentDesignRefs(store)],
    ask: (prompt) => claudeAsk(prompt, { system: renderPrompt("interview/writer", {}), effort: "low", maxMinutes: 1.5 }),
  });
  if (!made.ok) return fail(made.error, 422);

  const voice = await voiceStatus();
  const loop = store.createLoop({
    status: "draft",
    preset: request.preset,
    createdAt: new Date().toISOString(),
    startedAt: null,
    finishedAt: null,
    settings,
    engine: { stt: voice.stt?.model ?? "small.en", tts: voice.tts?.engine ?? "kokoro", brain: MODEL },
    rounds: made.rounds,
    currentRound: 0,
    report: null,
    ...(request.job ? { job: request.job } : {}),
  });
  return NextResponse.json({ n: loop.n, status: loop.status }, { status: 201 });
}
