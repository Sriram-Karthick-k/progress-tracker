"use client";

// The room of an English conversation: the words Sam teaches on the left, Sam and the controls on the right. The talking is
// the same machinery as an interview round (useInterviewer, the speech engine, the microphone); what differs is the partner,
// that nothing is timed or scored, and that each word Sam teaches is shown here the moment Sam says it.

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Check, Keyboard, Loader2, Mic, Pause, Play, RotateCw, Square, WifiOff, X } from "lucide-react";
import { InterviewerPanel } from "@/components/interview/InterviewerPanel";
import { EngineLine } from "@/components/interview/EngineLine";
import { PcOnlyNotice } from "@/components/interview/PcOnlyNotice";
import { useInterviewer } from "@/components/interview/hooks/useInterviewer";
import { useMediaQuery } from "@/components/interview/hooks/useMediaQuery";
import { useMicStream } from "@/components/interview/hooks/useMicStream";
import { useRoundClock } from "@/components/interview/hooks/useRoundClock";
import { useVoiceEngine } from "@/components/interview/hooks/useVoiceEngine";
import { PARTNER_NAME, type EnglishSession } from "@/lib/english";
import { sameWord } from "@/lib/englishWords";
import type { LoopSettings } from "@/lib/interviewTypes";
import { clockText, type ShownWord } from "./shared";
import { WordsPanel } from "./WordsPanel";

type Phase = "ready" | "live" | "paused" | "ending";
const NO_LIMIT_MIN = 24 * 60;
const ROLE = "English conversation partner";

type Props = {
  session: EnglishSession;
  settings: LoopSettings;
  /** Words the speech recogniser should expect: the words learned so far. */
  hints: string[];
};

export function EnglishRoom(props: Props) {
  const wide = useMediaQuery("(min-width: 768px)");
  if (wide === null) return null;
  if (!wide) return <PcOnlyNotice title="Speaking practice runs on the PC" text="The microphone and the speech engine live on the computer the app runs on. Open this page there as localhost. Your words and past conversations can be read from here." href="/practice/english" label="Back to English" />;
  return <Room {...props} />;
}

async function patch(id: number, body: Record<string, unknown>, keepalive = false): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const res = await fetch(`/api/practice/english/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), keepalive });
    if (res.ok) return { ok: true };
    const j = (await res.json().catch(() => null)) as { error?: string } | null;
    return { ok: false, error: j?.error ?? "The app did not accept that." };
  } catch {
    return { ok: false, error: "Could not reach the app. Is it still running?" };
  }
}

function Room({ session, settings, hints }: Props) {
  const router = useRouter();
  const id = session.id;
  const [phase, setPhase] = useState<Phase>("ready");
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [typeRequest, setTypeRequest] = useState(0);
  const [restarting, setRestarting] = useState(false);
  // newest first; the ones from before a reload are not "fresh"
  const [words, setWords] = useState<ShownWord[]>(() => [...session.words].reverse().map(({ word, meaning, example }) => ({ word, meaning, example })));

  const clockRef = useRef<() => number>(() => session.elapsedSec * 1000);
  const frameRef = useRef<(pcm: ArrayBuffer) => void>();
  const voice = useVoiceEngine({ watchMs: 3000 });
  const mic = useMicStream((pcm) => frameRef.current?.(pcm));
  const secs = () => Math.round(clockRef.current() / 1000);

  const interviewer = useInterviewer({
    n: id,
    round: 0,
    base: `/api/practice/english/${id}`,
    settings,
    voice,
    nowMs: () => clockRef.current(),
    hints,
    initialLines: session.turns.map((t) => ({ who: t.who === "me" ? "me" : "interviewer", text: t.text })),
    initialHints: 0,
    beforeTurn: async () => false,
    onEndRound: () => undefined,
    onWord: (w) => setWords((all) => [{ ...w, fresh: true }, ...all.filter((x) => !sameWord(x.word, w.word)).map((x) => ({ ...x, fresh: false }))]),
  });
  frameRef.current = interviewer.onFrame;

  const clock = useRoundClock({ timeBoxMin: NO_LIMIT_MIN, startSec: session.elapsedSec, running: phase === "live" });
  clockRef.current = clock.elapsedMs;

  const hasTurns = session.turns.length > 0 || interviewer.lines.length > 0;
  const name = PARTNER_NAME;

  // ---- the voice engine going away mid-conversation: carry on by typing, and pick the voice up again when it is back
  const engineDown = (phase === "live" || phase === "paused") && !!voice.info && voice.info.state !== "ready";
  const wasDown = useRef(false);
  const wasReady = useRef(voice.ready);
  useEffect(() => {
    if (engineDown && !wasDown.current) setTypeRequest((t) => t + 1);
    wasDown.current = engineDown;
  }, [engineDown]);
  useEffect(() => {
    if (voice.ready && !wasReady.current && (phase === "live" || phase === "paused")) interviewer.reconnect();
    wasReady.current = voice.ready;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [voice.ready]);

  async function restartEngine() {
    setRestarting(true);
    await voice.restart();
    setRestarting(false);
  }

  // ---- start, pause, end ------------------------------------------------------------------------------------------

  async function start() {
    setStarting(true);
    setStartError(null);
    await voice.unlockAudio();
    if (mic.status !== "live" && !(await mic.start())) {
      setStarting(false); // the reason is on the card; pressing the button again tries once more
      return;
    }
    setStarting(false);
    interviewer.begin(hasTurns);
    setPhase("live");
  }

  function pause() {
    if (phase !== "live") return;
    interviewer.pause();
    setPhase("paused");
    void patch(id, { action: "progress", elapsedSec: secs() });
  }

  function resume() {
    interviewer.resume();
    setPhase("live");
  }

  const ending = useRef(false);
  async function end() {
    if (ending.current) return;
    ending.current = true;
    setConfirmEnd(false);
    const wasLive = phase === "live";
    setPhase("ending");
    interviewer.pause(); // keeps what was heard of Sam's last words
    await interviewer.settled();
    const r = await patch(id, { action: "end", elapsedSec: secs() });
    if (!r.ok) {
      setBanner(`The conversation could not be ended: ${r.error}`);
      ending.current = false;
      setPhase("paused");
      if (wasLive) resume();
      return;
    }
    interviewer.halt();
    mic.stop();
    router.refresh(); // the page now shows the recap
  }

  // leaving the page while it runs (reload, closing the tab, another link): keep the clock
  const state = useRef({ phase, secs });
  state.current = { phase, secs };
  useEffect(() => {
    const leave = () => {
      if (state.current.phase === "live" || state.current.phase === "paused") void patch(id, { action: "progress", elapsedSec: state.current.secs() }, true);
    };
    window.addEventListener("pagehide", leave);
    return () => {
      window.removeEventListener("pagehide", leave);
      leave();
    };
  }, [id]);

  // ---- keyboard: Space (hold to talk), M, H, R, T, Esc ---------------------------------------------------------------

  const { hold, request, turnMode } = interviewer;
  const { muted, setMuted } = mic;
  useEffect(() => {
    if (phase !== "live") return;
    const typing = (t: EventTarget | null) => {
      const el = t as HTMLElement | null;
      return !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
    };
    const down = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "Escape") {
        setDrawer(false);
        setConfirmEnd(false);
        return;
      }
      if (typing(e.target)) return;
      if (e.code === "Space") {
        if (turnMode === "ptt") {
          e.preventDefault();
          if (!e.repeat) hold(true);
        }
        return;
      }
      const k = e.key.toLowerCase();
      if (k === "m") setMuted(!muted);
      else if (k === "h") request("hint");
      else if (k === "r") request("repeat");
      else if (k === "t") setDrawer((d) => !d);
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === "Space") hold(false);
    };
    const blur = () => hold(false);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, [phase, turnMode, muted, hold, request, setMuted]);

  const running = phase === "live";

  return (
    <div className="flex min-h-[calc(100dvh-3.5rem)] flex-col gap-3 px-3 py-3 sm:px-4 lg:h-screen lg:min-h-0">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-4">
          <Link href="/practice/english" aria-label="Back to English practice" className="grid h-9 w-9 place-items-center rounded-lg border border-white/10 text-slate-300 transition hover:bg-white/[0.06] hover:text-white">
            <ArrowLeft size={16} />
          </Link>
          <div className="min-w-0">
            <h1 className="truncate text-sm font-bold text-white">English practice</h1>
            <p className="truncate text-[11px] text-slate-500">
              Conversation {id} · with {name}
              {session.topic ? ` · ${session.topic}` : ""}
            </p>
          </div>
          {(phase === "live" || phase === "paused") && (
            <span className="rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 text-sm font-semibold tabular-nums text-slate-200" aria-label="Time talking">
              {clockText(clock.elapsedSec)}
            </span>
          )}
        </div>

        {(phase === "live" || phase === "paused") && (
          <div className="flex items-center rounded-lg border border-white/10 bg-white/[0.03] p-0.5" role="group" aria-label="Conversation controls">
            {confirmEnd ? (
              <>
                <span className="px-2.5 text-xs text-slate-300">End this conversation?</span>
                <button type="button" onClick={() => void end()} className="inline-flex items-center gap-1.5 rounded-md bg-rose-500/20 px-3 py-1.5 text-xs font-semibold text-rose-100 hover:bg-rose-500/30">
                  <Check size={14} /> End it
                </button>
                <button type="button" onClick={() => setConfirmEnd(false)} aria-label="Keep talking" className="grid h-8 w-8 place-items-center rounded-md text-slate-400 hover:text-white">
                  <X size={14} />
                </button>
              </>
            ) : (
              <>
                {phase === "live" ? (
                  <button type="button" onClick={pause} className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-white/[0.08]">
                    <Pause size={14} /> Pause
                  </button>
                ) : (
                  <button type="button" onClick={resume} className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-white/[0.08]">
                    <Play size={14} /> Resume
                  </button>
                )}
                <button type="button" onClick={() => setConfirmEnd(true)} className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold text-slate-300 hover:bg-white/[0.08] hover:text-white">
                  <Square size={13} /> Finish
                </button>
              </>
            )}
          </div>
        )}
      </header>

      {engineDown && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-100">
          <span className="flex min-w-0 items-center gap-2">
            <WifiOff size={14} className="shrink-0" aria-hidden />
            {voice.info?.state === "starting" ? "The voice engine is restarting." : "The voice engine stopped."} Type what you want to say until it is back.
          </span>
          <span className="flex items-center rounded-lg border border-amber-300/30 p-0.5" role="group" aria-label="Voice engine stopped">
            <button type="button" onClick={() => setTypeRequest((t) => t + 1)} className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-semibold hover:bg-amber-500/20">
              <Keyboard size={13} aria-hidden /> Type instead
            </button>
            <button type="button" onClick={() => void restartEngine()} disabled={restarting || voice.info?.state === "starting"} className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-semibold hover:bg-amber-500/20 disabled:opacity-50">
              {restarting || voice.info?.state === "starting" ? <Loader2 size={13} className="animate-spin" aria-hidden /> : <RotateCw size={13} aria-hidden />} Restart engine
            </button>
          </span>
        </div>
      )}

      {banner && (
        <div role="alert" className="flex items-start justify-between gap-3 rounded-lg border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-100">
          <span>{banner}</span>
          <button type="button" onClick={() => setBanner(null)} aria-label="Dismiss" className="text-amber-200 hover:text-white">
            <X size={14} />
          </button>
        </div>
      )}

      <div className="relative flex min-h-0 flex-1 gap-3">
        <div className="flex min-h-[24rem] min-w-0 flex-[3] flex-col">
          <WordsPanel words={words} />
        </div>
        <div className="flex min-h-[32rem] min-w-0 flex-1 flex-col lg:w-[380px] lg:flex-none">
          <InterviewerPanel
            persona="friendly"
            name={name}
            role={ROLE}
            quickLabels={{ hint: "Word help", repeat: "Say again", think: "I need a minute" }}
            live={interviewer.live}
            captionsShown={settings.captionsShown}
            revealEmotion={false}
            outputLevel={voice.outputLevel}
            progress={interviewer.progress}
            mic={{ level: mic.level, muted: mic.muted, status: mic.status, error: mic.error }}
            turnMode={interviewer.turnMode}
            holding={interviewer.holding}
            hintsUsed={0}
            lines={interviewer.lines}
            drawerOpen={drawer}
            disabled={!running}
            onDrawer={setDrawer}
            onMode={interviewer.setTurnMode}
            onToggleMute={() => mic.setMuted(!mic.muted)}
            onRetryMic={() => void mic.start(mic.deviceId)}
            onHold={interviewer.hold}
            onHint={() => interviewer.request("hint")}
            onRepeat={() => interviewer.request("repeat")}
            onThink={() => interviewer.request("think")}
            onType={interviewer.typeTurn}
            openTyping={typeRequest}
            onRetryReply={interviewer.retry}
            speechError={interviewer.sttError}
            onRetrySpeech={interviewer.reconnect}
          />
        </div>

        {phase !== "live" && (
          <div className="absolute inset-0 z-20 grid place-items-center rounded-2xl bg-slate-950/70 p-4 backdrop-blur-sm">
            {phase === "ready" && (
              <div className="w-full max-w-md rounded-2xl border border-white/10 bg-slate-900 p-6 shadow-2xl">
                <div className="flex items-center gap-3">
                  <div className="grid h-10 w-10 place-items-center rounded-xl bg-indigo-500/20 text-indigo-200">
                    <Mic size={20} aria-hidden />
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-white">{hasTurns ? "Carry on talking" : "Ready when you are"}</h2>
                    <p className="text-xs text-slate-400">
                      {name} · no timer · nothing is scored
                    </p>
                  </div>
                </div>
                <ul className="mt-4 space-y-1.5 text-xs text-slate-400">
                  <li>{name} talks with you and brings new words as you go. Each one shows up on the left with what it means.</li>
                  <li>Stuck for a word? Say what you mean in other words, or press Word help. {name} gives you the word.</li>
                  <li>Take your time. {name} waits a little longer than an interviewer before answering, and you can interrupt at any time.</li>
                </ul>
                <div className="mt-4">
                  <EngineLine engine={voice.info} onRestart={() => void voice.restart()} />
                </div>
                {(startError || mic.error) && (
                  <p role="alert" className="mt-3 rounded-lg border border-rose-400/30 bg-rose-500/10 p-3 text-xs text-rose-200">
                    {startError ?? mic.error}
                  </p>
                )}
                <button
                  type="button"
                  onClick={() => void start()}
                  disabled={starting || !voice.ready}
                  className="mt-5 inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 text-sm font-semibold text-onaccent transition hover:brightness-110 disabled:opacity-50"
                >
                  {starting ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <Play size={16} aria-hidden />}
                  {hasTurns ? "Continue" : "Start talking"}
                </button>
                <p className="mt-2 text-center text-[11px] text-slate-500">The browser will ask for the microphone.</p>
              </div>
            )}

            {phase === "paused" && (
              <div className="w-full max-w-xs rounded-2xl border border-white/10 bg-slate-900 p-6 text-center shadow-2xl">
                <h2 className="text-base font-bold text-white">Paused</h2>
                <p className="mt-1 text-xs text-slate-400">The clock is stopped and {name} is not listening.</p>
                <button type="button" onClick={resume} className="mt-4 inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 text-sm font-semibold text-onaccent hover:brightness-110">
                  <Play size={15} aria-hidden /> Resume
                </button>
              </div>
            )}

            {phase === "ending" && (
              <div role="status" className="flex items-center gap-2.5 rounded-2xl border border-white/10 bg-slate-900 px-5 py-4 text-sm text-slate-200 shadow-2xl">
                <Loader2 size={16} className="animate-spin" aria-hidden /> Wrapping up…
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
