"use client";

// The live room of one round: the workspace of that round's type (code editor, class sketch, whiteboard, or none for the
// final interview) on the left, the interviewer on the right, a clock and a few controls on top.
// Everything that talks is in the hooks (useInterviewer); this file lays the room out, keeps the workspace saved, walks the
// round through its states (ready, live, paused, ended) and handles the keyboard. Between rounds the BreakScreen takes over.

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Check, Code2, Keyboard, Loader2, MessagesSquare, Mic, Pause, PenLine, PenTool, Play, RotateCw, Square, WifiOff, X } from "lucide-react";
import { workspaceView } from "@/lib/interviewScene";
import { INTERVIEWER_NAMES, ROUND_LABEL, type LoopStatus, type PublicLoop, type RoundStatus } from "@/lib/interviewTypes";
import { BreakScreen } from "./BreakScreen";
import { EngineLine } from "./EngineLine";
import { InterviewerPanel } from "./InterviewerPanel";
import { PcOnlyNotice } from "./PcOnlyNotice";
import { RoundClock } from "./RoundClock";
import { RoundStepper } from "./RoundStepper";
import { useInterviewer } from "./hooks/useInterviewer";
import { useMediaQuery } from "./hooks/useMediaQuery";
import { useMicStream } from "./hooks/useMicStream";
import { useRoundClock } from "./hooks/useRoundClock";
import { useVoiceEngine } from "./hooks/useVoiceEngine";
import { CodeWorkspace } from "./workspaces/CodeWorkspace";
import { DesignWorkspace } from "./workspaces/DesignWorkspace";
import { WhiteboardWorkspace } from "./workspaces/WhiteboardWorkspace";

type Phase = "ready" | "live" | "paused" | "ended";
type PatchResult = { ok: true } | { ok: false; error: string };

async function patchLoop(n: number, body: Record<string, unknown>, keepalive = false): Promise<PatchResult> {
  try {
    const res = await fetch(`/api/interview/${n}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), keepalive });
    if (res.ok) return { ok: true };
    const j = (await res.json().catch(() => null)) as { error?: string } | null;
    return { ok: false, error: j?.error ?? "The app did not accept that." };
  } catch {
    return { ok: false, error: "Could not reach the app. Is it still running?" };
  }
}

type RoomProps = {
  loop: PublicLoop;
  roundIndex: number;
  /** Words the speech recogniser should expect in this round. */
  words: string[];
  /** Start the round as soon as the engine is ready (coming from "Start now" on the break screen). */
  autoStart?: boolean;
};

export function LiveRoom(props: RoomProps) {
  const wide = useMediaQuery("(min-width: 768px)");
  if (wide === null) return null;
  if (!wide) return <PcOnlyNotice />;
  return <Room {...props} />;
}

const SECTION_LABEL = { code: "Code", text: "Sketch", canvas: "Board", none: "" } as const;
const SECTION_ICON = { code: Code2, text: PenLine, canvas: PenTool, none: Code2 } as const;

function Room({ loop, roundIndex, words, autoStart }: RoomProps) {
  const router = useRouter();
  const n = loop.n;
  const round = loop.rounds.find((r) => r.i === roundIndex)!;
  const kind = round.workspace.kind;
  const nextRound = loop.rounds.find((r) => r.i > roundIndex && r.status === "pending") ?? loop.rounds.find((r) => r.i !== roundIndex && r.status === "pending") ?? null;
  const name = INTERVIEWER_NAMES[loop.settings.persona];
  const secs = () => Math.round(clockRef.current() / 1000);

  const [loopStatus, setLoopStatus] = useState<LoopStatus>(loop.status);
  const [roundStatus, setRoundStatus] = useState<RoundStatus>(round.status);
  const [phase, setPhase] = useState<Phase>(() => (["analyzing", "done", "abandoned"].includes(loop.status) || ["break", "done", "skipped"].includes(round.status) ? "ended" : "ready"));
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [drawer, setDrawer] = useState(loop.settings.transcriptDrawer);
  const [tab, setTab] = useState<"work" | "talk">(kind === "none" ? "talk" : "work");
  const [typeRequest, setTypeRequest] = useState(0);
  const [restarting, setRestarting] = useState(false);

  // ---- the pieces ------------------------------------------------------------------------------------------------

  const clockRef = useRef<() => number>(() => round.elapsedSec * 1000);
  const frameRef = useRef<(pcm: ArrayBuffer) => void>();
  const voice = useVoiceEngine({ watchMs: 3000 }); // the room asks often, so an engine that died is noticed within seconds
  const mic = useMicStream((pcm) => frameRef.current?.(pcm));

  // the workspace is saved a moment after the last change, and always before the interviewer is told anything
  const ws = useRef({ content: round.workspace.content, language: round.workspace.language, text: round.workspace.text ?? "", dirty: false, told: workspaceView(round.workspace) });
  const saveTimer = useRef<ReturnType<typeof setTimeout>>();
  const saving = useRef<Promise<unknown>>(Promise.resolve());
  const saveWorkspace = useCallback(() => {
    clearTimeout(saveTimer.current);
    if (!ws.current.dirty) return saving.current;
    ws.current.dirty = false;
    const { content, language, text } = ws.current;
    const notes = kind === "canvas" ? { text } : {};
    saving.current = saving.current.then(() => patchLoop(n, { action: "workspace", round: roundIndex, content, language, ...notes, elapsedSec: Math.round(clockRef.current() / 1000) }));
    return saving.current;
  }, [n, roundIndex, kind]);

  const interviewer = useInterviewer({
    n,
    round: roundIndex,
    settings: loop.settings,
    voice,
    nowMs: () => clockRef.current(),
    hints: words,
    initialLines: round.turns.map((t) => ({ who: t.who === "me" ? "me" : "interviewer", text: t.text })),
    initialHints: round.hintsUsed,
    beforeTurn: async () => {
      await saveWorkspace();
      const seen = workspaceView({ kind, content: ws.current.content, text: ws.current.text });
      const changed = seen !== ws.current.told;
      ws.current.told = seen;
      return changed;
    },
    onEndRound: (reason) => void endRound(reason),
  });
  frameRef.current = interviewer.onFrame;

  const clock = useRoundClock({ timeBoxMin: round.timeBoxMin, startSec: round.elapsedSec, running: phase === "live", onZero: () => interviewer.request("end-time") });
  clockRef.current = clock.elapsedMs;

  // ---- walking the loop ---------------------------------------------------------------------------------------------

  const hasTurns = round.turns.length > 0 || interviewer.lines.length > 0;

  // ---- the voice engine going away mid-round: the round carries on by typing, and picks the voice up again when it is back
  const engineDown = (phase === "live" || phase === "paused") && !!voice.info && voice.info.state !== "ready";
  const wasDown = useRef(false);
  const wasReady = useRef(voice.ready);
  useEffect(() => {
    if (engineDown && !wasDown.current) setTypeRequest((t) => t + 1); // the typing box is open before anyone has to ask for it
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

  async function startOrContinue() {
    setStarting(true);
    setStartError(null);
    await voice.unlockAudio();
    if (mic.status !== "live" && !(await mic.start())) {
      setStarting(false); // the reason is on the card; pressing the button again tries once more
      return;
    }
    // the page may have been drawn a moment before the last "pause" (a reload) landed: ask the server where things stand
    const fresh = (await fetch(`/api/interview/${n}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null)) as PublicLoop | null;
    const status = fresh?.status ?? loopStatus;
    const roundNow = fresh?.rounds.find((r) => r.i === roundIndex);
    const roundState = roundNow?.status ?? roundStatus;
    const resuming = hasTurns || (roundNow?.turns.length ?? 0) > 0 || roundState === "live";
    const moves: string[] = status === "draft" ? ["ready", "start"] : status === "ready" ? ["start"] : status === "paused" ? ["resume"] : [];
    for (const action of moves) {
      const r = await patchLoop(n, { action });
      if (!r.ok) return fail(r.error);
    }
    setLoopStatus("live");
    if (roundState === "pending") {
      const r = await patchLoop(n, { action: "round.start", round: roundIndex });
      if (!r.ok) return fail(r.error);
      setRoundStatus("live");
    }
    setStarting(false);
    interviewer.begin(resuming);
    setPhase("live");
  }

  // "Start now" on the break screen: begin this round as soon as the speech engine answers
  const autoStarted = useRef(false);
  useEffect(() => {
    if (!autoStart || autoStarted.current || phase !== "ready" || !voice.ready) return;
    autoStarted.current = true;
    window.history.replaceState(null, "", `/interview/${n}/live`);
    void startOrContinue();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStart, phase, voice.ready]);

  function fail(error: string) {
    setStartError(error);
    setStarting(false);
  }

  async function pauseRound() {
    if (phase !== "live") return;
    const elapsedSec = secs();
    interviewer.pause();
    setPhase("paused");
    await saveWorkspace();
    const r = await patchLoop(n, { action: "pause", elapsedSec });
    if (r.ok) setLoopStatus("paused");
    else setBanner(r.error);
  }

  async function resumeRound() {
    const r = await patchLoop(n, { action: "resume" });
    if (!r.ok) {
      setBanner(r.error);
      return;
    }
    setLoopStatus("live");
    interviewer.resume();
    setPhase("live");
  }

  const ending = useRef(false);
  async function endRound(reason: "done" | "timeout" | "manual") {
    if (ending.current) return;
    ending.current = true;
    setConfirmEnd(false);
    const elapsedSec = secs();
    const wasLive = phase === "live";
    interviewer.pause(); // keeps what was heard of the interviewer's last words
    await interviewer.settled();
    await saveWorkspace();
    const r = await patchLoop(n, { action: "round.end", round: roundIndex, reason, elapsedSec });
    if (!r.ok) {
      // not ended: stay in the room as it was, so End round can be pressed again
      setBanner(`The round could not be ended: ${r.error}`);
      ending.current = false;
      if (wasLive) interviewer.resume();
      return;
    }
    interviewer.halt();
    mic.stop();
    setRoundStatus("break");
    setPhase("ended");
  }

  async function skipNext(): Promise<string | null> {
    if (!nextRound) return "There is no round to skip.";
    const r = await patchLoop(n, { action: "round.skip", round: nextRound.i });
    if (!r.ok) return r.error;
    router.refresh(); // the page picks the round that is up next, or the report when none is left
    return null;
  }

  // leaving the page while live (reload, closing the tab, another link): pause the loop so the clock stops
  const live = useRef({ phase, secs });
  live.current = { phase, secs };
  useEffect(() => {
    const leave = () => {
      if (live.current.phase === "live") void patchLoop(n, { action: "pause", elapsedSec: live.current.secs() }, true);
    };
    window.addEventListener("pagehide", leave);
    return () => {
      window.removeEventListener("pagehide", leave);
      leave();
    };
  }, [n]);

  // ---- keyboard: Space (hold to talk), M, H, R, T, Esc ------------------------------------------------------------

  const { hold, request, turnMode } = interviewer;
  const { muted, setMuted } = mic;
  useEffect(() => {
    if (phase !== "live") return;
    const typing = (t: EventTarget | null) => {
      const el = t as HTMLElement | null;
      return !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || !!el.closest?.("[data-workspace]"));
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

  // ---- the editor -------------------------------------------------------------------------------------------------------

  function onWork(next: { content: string; language?: string | null; text?: string }) {
    ws.current = { ...ws.current, ...next, dirty: true };
    interviewer.noteActivity();
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => void saveWorkspace(), 800);
  }

  const problem = interviewer.lines.find((l) => l.who === "interviewer")?.text ?? "";
  const running = phase === "live";
  const engine = voice.info;
  const total = round.timeBoxMin;

  return (
    <div className="flex min-h-[calc(100dvh-3.5rem)] flex-col gap-3 px-3 py-3 sm:px-4 lg:h-screen lg:min-h-0">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-4">
          <Link href="/interview" aria-label="Back to Interview" className="grid h-9 w-9 place-items-center rounded-lg border border-white/10 text-slate-300 transition hover:bg-white/[0.06] hover:text-white">
            <ArrowLeft size={16} />
          </Link>
          <div className="min-w-0">
            <h1 className="truncate text-sm font-bold text-white">{round.type === "final" ? ROUND_LABEL.final : `${ROUND_LABEL[round.type]} round`}</h1>
            <p className="text-[11px] text-slate-500">
              Interview #{n} · {total} min · with {name}
            </p>
          </div>
          {phase !== "ready" && phase !== "ended" && <RoundClock leftSec={clock.leftSec} over={clock.over} running={running} />}
        </div>

        <div className="order-last w-full min-w-0 sm:order-none sm:w-auto">
          <RoundStepper rounds={loop.rounds.map((r) => ({ i: r.i, type: r.type, status: r.i === roundIndex ? roundStatus : r.status }))} current={roundIndex} />
        </div>

        {(phase === "live" || phase === "paused") && (
          <div className="flex items-center rounded-lg border border-white/10 bg-white/[0.03] p-0.5" role="group" aria-label="Round controls">
            {confirmEnd ? (
              <>
                <span className="px-2.5 text-xs text-slate-300">End this round for good?</span>
                <button type="button" onClick={() => void endRound("manual")} className="inline-flex items-center gap-1.5 rounded-md bg-rose-500/20 px-3 py-1.5 text-xs font-semibold text-rose-100 hover:bg-rose-500/30">
                  <Check size={14} /> End round
                </button>
                <button type="button" onClick={() => setConfirmEnd(false)} aria-label="Keep going" className="grid h-8 w-8 place-items-center rounded-md text-slate-400 hover:text-white">
                  <X size={14} />
                </button>
              </>
            ) : (
              <>
                {phase === "live" ? (
                  <button type="button" onClick={() => void pauseRound()} className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-white/[0.08]">
                    <Pause size={14} /> Pause
                  </button>
                ) : (
                  <button type="button" onClick={() => void resumeRound()} className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-white/[0.08]">
                    <Play size={14} /> Resume
                  </button>
                )}
                <button type="button" onClick={() => setConfirmEnd(true)} className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold text-slate-300 hover:bg-white/[0.08] hover:text-white">
                  <Square size={13} /> End round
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
            {voice.info?.state === "starting" ? "The voice engine is restarting." : "The voice engine stopped."} The round carries on: type your answers until it is back.
          </span>
          <span className="flex items-center rounded-lg border border-amber-300/30 p-0.5" role="group" aria-label="Voice engine stopped">
            <button
              type="button"
              onClick={() => {
                setTab("talk");
                setTypeRequest((t) => t + 1);
              }}
              className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-semibold hover:bg-amber-500/20"
            >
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

      {kind !== "none" && (
        <div className="flex gap-1 rounded-lg border border-white/10 bg-white/[0.03] p-0.5 lg:hidden" role="tablist" aria-label="Room">
          {(
            [
              { id: "work", label: SECTION_LABEL[kind], Icon: SECTION_ICON[kind] },
              { id: "talk", label: name, Icon: MessagesSquare },
            ] as const
          ).map(({ id, label, Icon }) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold ${tab === id ? "bg-indigo-500/25 text-white" : "text-slate-400"}`}>
              <Icon size={14} aria-hidden /> {label}
            </button>
          ))}
        </div>
      )}

      <div className="relative flex min-h-0 flex-1 gap-3">
        {kind !== "none" && (
          <section aria-label={SECTION_LABEL[kind]} data-workspace className={`${tab === "work" ? "flex" : "hidden"} min-h-[24rem] min-w-0 flex-[3] flex-col lg:flex`}>
            {kind === "code" && <CodeWorkspace initial={{ content: round.workspace.content, language: round.workspace.language }} problem={problem} readOnly={!running} onChange={(content, language) => onWork({ content, language })} />}
            {kind === "text" && <DesignWorkspace initial={round.workspace.content} problem={problem} readOnly={!running} onChange={(content) => onWork({ content })} />}
            {kind === "canvas" && <WhiteboardWorkspace initial={{ content: round.workspace.content, text: round.workspace.text ?? "" }} problem={problem} readOnly={!running} onChange={(content, text) => onWork({ content, text })} />}
          </section>
        )}
        <div className={`${kind === "none" || tab === "talk" ? "flex" : "hidden"} min-h-[32rem] min-w-0 flex-1 flex-col lg:flex ${kind === "none" ? "mx-auto w-full max-w-3xl" : "lg:w-[380px] lg:flex-none"}`}>
          <InterviewerPanel
            persona={loop.settings.persona}
            live={interviewer.live}
            captionsShown={loop.settings.captionsShown}
            revealEmotion={loop.settings.revealEmotion === "live"}
            large={kind === "none"}
            outputLevel={voice.outputLevel}
            progress={interviewer.progress}
            mic={{ level: mic.level, muted: mic.muted, status: mic.status, error: mic.error }}
            turnMode={interviewer.turnMode}
            holding={interviewer.holding}
            hintsUsed={interviewer.hintsUsed}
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
                    <h2 className="text-base font-bold text-white">{hasTurns ? "Continue the round" : "Ready when you are"}</h2>
                    <p className="text-xs text-slate-400">
                      {name} · {total} minutes · {kind === "none" ? `${name} will ask about you and your work` : `the ${round.type === "dsa" ? "problem" : "question"} stays hidden until ${name} asks it`}
                    </p>
                  </div>
                </div>
                <ul className="mt-4 space-y-1.5 text-xs text-slate-400">
                  <li>Talk like in a real interview. {name} answers when you pause, and you can interrupt at any time.</li>
                  <li>Your words show up about a phrase behind your voice. That is normal.</li>
                  <li>Hint, Repeat and “I need a minute” are on the right. Hints are counted in the report.</li>
                  {kind === "text" && <li>Write your classes and notes in the sketch. A class diagram goes in a mermaid block and is drawn beside it.</li>}
                  {kind === "canvas" && <li>Draw the system on the board and write numbers in the notes. {name} is told what you draw, in words.</li>}
                </ul>
                <div className="mt-4">
                  <EngineLine engine={engine} onRestart={() => void voice.restart()} />
                </div>
                {(startError || mic.error) && (
                  <p role="alert" className="mt-3 rounded-lg border border-rose-400/30 bg-rose-500/10 p-3 text-xs text-rose-200">
                    {startError ?? mic.error}
                  </p>
                )}
                <button
                  type="button"
                  onClick={() => void startOrContinue()}
                  disabled={starting || !voice.ready}
                  className="mt-5 inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 text-sm font-semibold text-onaccent transition hover:brightness-110 disabled:opacity-50"
                >
                  {starting ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <Play size={16} aria-hidden />}
                  {hasTurns ? "Continue" : "Start the round"}
                </button>
                <p className="mt-2 text-center text-[11px] text-slate-500">The browser will ask for the microphone.</p>
              </div>
            )}

            {phase === "paused" && (
              <div className="w-full max-w-xs rounded-2xl border border-white/10 bg-slate-900 p-6 text-center shadow-2xl">
                <h2 className="text-base font-bold text-white">Paused</h2>
                <p className="mt-1 text-xs text-slate-400">The clock is stopped and {name} is not listening.</p>
                <button type="button" onClick={() => void resumeRound()} className="mt-4 inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 text-sm font-semibold text-onaccent hover:brightness-110">
                  <Play size={15} aria-hidden /> Resume
                </button>
              </div>
            )}

            {phase === "ended" && (
              <BreakScreen
                n={n}
                round={round}
                next={nextRound}
                minutes={Math.round(clock.elapsedSec / 60)}
                hints={interviewer.hintsUsed}
                onStart={() => router.replace(`/interview/${n}/live?go=1`)}
                onSkip={skipNext}
              />
            )}
          </div>
        )}
      </div>
    </div>
  );
}
