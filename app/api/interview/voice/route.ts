import { NextRequest, NextResponse } from "next/server";
import { LOCAL_ONLY_MESSAGE, isLocalRequest } from "@/lib/server/localOnly";
import { needsStart, restartVoice, startSetup, startVoice, stopVoice, voiceStatus, type VoiceStatus } from "@/lib/voice/voiceEngine";

// The voice engine of the Interview module (lib/voice/voiceEngine.ts: a Python service on 127.0.0.1).
//
// GET  /api/interview/voice  -> { state, detail, stt, tts, benchmark, url, token }
//        starts a stopped engine the first time it is asked, so opening the Interview page is enough.
//        While the one-time setup runs (or after it failed) `setup` has { step, pct, message, log, error }.
//        `url` and `token` are what the page needs to talk to the service directly (WebSocket and audio).
// POST /api/interview/voice  -> { action: "setup" | "start" | "stop" | "restart" } and the same answer as GET
//        "setup" runs voice-service/setup.ps1 in the background (safe to repeat: it skips what is done) and starts the
//        engine when it succeeds.
//
// Everything is for the PC the app runs on. From another device the answer is a plain "voice runs on the PC".

export const dynamic = "force-dynamic";

/** The port the page was opened on: the voice service accepts requests from that origin only. */
function appPort(req: NextRequest): number {
  const host = req.headers.get("host") ?? "";
  const port = Number(host.split(":").pop());
  return Number.isInteger(port) && port > 0 && port < 65536 ? port : 7373;
}

const remote = (): VoiceStatus => ({ state: "error", detail: "Voice runs on the PC.", stt: null, tts: null, benchmark: null, setup: null, url: null, token: null });

export async function GET(req: NextRequest) {
  if (!isLocalRequest(req)) return NextResponse.json(remote());
  if (needsStart()) await startVoice(appPort(req));
  return NextResponse.json(await voiceStatus());
}

export async function POST(req: NextRequest) {
  if (!isLocalRequest(req)) return NextResponse.json({ error: LOCAL_ONLY_MESSAGE }, { status: 403 });
  const body = await req.json().catch(() => null);
  switch (body?.action) {
    case "setup":
      return NextResponse.json(await startSetup(appPort(req)));
    case "start":
      return NextResponse.json(await startVoice(appPort(req)));
    case "stop":
      return NextResponse.json(await stopVoice());
    case "restart":
      return NextResponse.json(await restartVoice(appPort(req)));
    default:
      return NextResponse.json({ error: "bad request" }, { status: 400 });
  }
}
