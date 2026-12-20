"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Loader2, Maximize, Mic, Minimize, Pause, Play } from "lucide-react";
import { Player, type PlayerRef, type RenderFullscreenButton, type RenderPlayPauseButton } from "@remotion/player";
import { Card } from "@/components/ui";
import { FPS, HEIGHT, WIDTH, compileTimeline, type StepMedia } from "@/lib/lesson/timeline";
import type { Lesson } from "@/lib/lesson/types";
import type { MediaStatus } from "@/lib/lessonMedia";
import { LessonVideo, type LessonVideoProps } from "./video/LessonVideo";

// The lesson as a video: a Remotion player with the picture, the captions and the voice-over.
// The voice-over is made once by the local voice engine (/api/lessons/<id>/media) and saved; this component asks for it,
// shows how far the making has got, and plays the video when it is ready. Without it the video still plays, with captions only.

type Phase =
  | { kind: "checking" }
  | { kind: "building"; done: number; total: number }
  | { kind: "ready"; media: StepMedia[]; master: string | null }
  | { kind: "silent"; why: string; retry: boolean };

const SPEEDS = [0.75, 1, 1.25, 1.5];
const SKIP_FRAMES = 5 * FPS; // the arrow keys move five seconds

// The player draws its own buttons and wraps whatever these return, so a roomy box here is what makes a button easy to hit on a phone.
const HIT = "flex h-10 w-10 items-center justify-center text-white";
const renderPlayPause: RenderPlayPauseButton = ({ playing, isBuffering }) =>
  isBuffering ? (
    <span className={HIT}>
      <Loader2 size={20} className="animate-spin" aria-hidden />
    </span>
  ) : (
    <span className={HIT}>{playing ? <Pause size={20} fill="currentColor" aria-hidden /> : <Play size={20} fill="currentColor" aria-hidden />}</span>
  );
// The mute button is the player's own (it has to keep its click handler), so its hit area is grown with padding instead.
const MUTE_HIT = '[data-testid="lesson-video"] button[aria-label$="sound"]{box-sizing:content-box!important;padding:8px!important}';
const renderFullscreen: RenderFullscreenButton = ({ isFullscreen }) => (
  <span className={HIT}>{isFullscreen ? <Minimize size={20} aria-hidden /> : <Maximize size={20} aria-hidden />}</span>
);

export function LessonVideoPlayer({ slug, lesson }: { slug: string; lesson: Lesson }) {
  const n = lesson.steps.length;
  const [phase, setPhase] = useState<Phase>({ kind: "checking" });
  const [attempt, setAttempt] = useState(0);
  const [skip, setSkip] = useState(false);
  const player = useRef<PlayerRef>(null);

  // ---- ask for the voice-over; make it if it is missing; wait for it -------------------------------------------------
  useEffect(() => {
    if (skip) {
      setPhase({ kind: "silent", why: "", retry: true });
      return;
    }
    let dead = false;
    let posted = false;
    let blobUrl: string | null = null; // the voice-over of the whole video, kept in memory so that seeking never asks the server again
    let timer: ReturnType<typeof setTimeout> | undefined;
    const id = encodeURIComponent(slug);
    const base = `/api/lessons/${id}/media`;
    const failed = (why: string, retry = true) => !dead && setPhase({ kind: "silent", why, retry });
    const toMedia = (s: MediaStatus): StepMedia[] | null => {
      if (s.steps.length !== n) return null;
      const out: StepMedia[] = [];
      for (const m of s.steps) {
        if (!m) return null;
        out.push({ durationSec: m.durationSec, words: m.words, url: `/api/lessons/${id}/audio/${m.file}` });
      }
      return out;
    };
    const ask = async (method: "GET" | "POST") => {
      try {
        const res = await fetch(base, { method, cache: "no-store" });
        if (dead) return;
        if (res.status === 403) return failed("The voice-over is made on the PC that runs this app, so on this device the lesson plays with captions only.", false);
        if (!res.ok) return failed(`The voice-over could not be made (HTTP ${res.status}).`);
        const s = (await res.json()) as MediaStatus;
        if (dead) return;
        if (s.state === "ready") {
          const media = toMedia(s);
          if (!media) return failed("The saved voice-over does not match this lesson.");
          let master: string | null = null;
          if (s.master) {
            master = `/api/lessons/${id}/audio/${s.master}`; // if it cannot be fetched into memory the player streams it: still one file
            try {
              const audio = await fetch(master);
              if (audio.ok) master = blobUrl = URL.createObjectURL(await audio.blob());
            } catch {
              /* streamed instead */
            }
            if (dead) return void (blobUrl && URL.revokeObjectURL(blobUrl));
          }
          return setPhase({ kind: "ready", media, master });
        }
        if (s.state === "error") return failed(s.error || "The voice-over could not be made.");
        if (s.state === "missing" && !posted) {
          posted = true;
          return void ask("POST");
        }
        setPhase({ kind: "building", done: s.done, total: s.total });
        timer = setTimeout(() => void ask("GET"), 1200);
      } catch {
        failed("The voice-over could not be reached.");
      }
    };
    setPhase({ kind: "checking" });
    void ask("GET");
    return () => {
      dead = true;
      clearTimeout(timer);
      if (blobUrl) URL.revokeObjectURL(blobUrl);
    };
  }, [slug, n, attempt, skip]);

  const timeline = useMemo(() => {
    if (phase.kind === "ready") return compileTimeline(lesson.steps, phase.media, phase.master);
    if (phase.kind === "silent") return compileTimeline(lesson.steps, lesson.steps.map(() => null));
    return null;
  }, [phase, lesson]);
  const inputProps = useMemo<LessonVideoProps | null>(() => (timeline ? { lesson, timeline } : null), [lesson, timeline]);

  // keys, as in any video player: Space plays and pauses, the arrows move five seconds (not while a button or a field has the keyboard)
  useEffect(() => {
    if (!timeline) return;
    const last = timeline.total - 1;
    const on = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if ((e.target as HTMLElement | null)?.closest("input, textarea, select, button, a, [contenteditable]")) return;
      const p = player.current;
      if (!p) return;
      if (e.code === "Space") {
        e.preventDefault();
        p.toggle();
      } else if (e.key === "ArrowRight") p.seekTo(Math.min(last, p.getCurrentFrame() + SKIP_FRAMES));
      else if (e.key === "ArrowLeft") p.seekTo(Math.max(0, p.getCurrentFrame() - SKIP_FRAMES));
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [timeline]);

  if (!timeline || !inputProps) return <Preparing phase={phase} onSkip={() => setSkip(true)} />;

  return (
    <div data-testid="lesson-video">
      <style>{MUTE_HIT}</style>
      <Card className="overflow-hidden">
        <div className="bg-black">
          <Player
            key={phase.kind}
            ref={player}
            component={LessonVideo}
            inputProps={inputProps}
            durationInFrames={timeline.total}
            compositionWidth={WIDTH}
            compositionHeight={HEIGHT}
            fps={FPS}
            controls
            clickToPlay
            spaceKeyToPlayOrPause={false}
            showPlaybackRateControl={SPEEDS}
            allowFullscreen
            renderPlayPauseButton={renderPlayPause}
            renderFullscreenButton={renderFullscreen}
            moveToBeginningWhenEnded
            numberOfSharedAudioTags={4}
            acknowledgeRemotionLicense
            renderPoster={() => <Poster lesson={lesson} />}
            showPosterWhenUnplayed
            posterFillMode="player-size"
            style={{ width: "100%" }}
          />
        </div>
      </Card>

      {phase.kind === "ready" ? (
        <p className="mt-3 flex items-center gap-1.5 text-xs text-slate-500">
          <Mic size={13} aria-hidden /> Voice-over made by the voice engine on this PC and saved, so it is never made again. Space plays and pauses, the arrow keys move five seconds.
        </p>
      ) : (
        <p className="mt-3 flex flex-wrap items-start gap-x-1.5 gap-y-1 text-xs text-amber-200">
          <AlertTriangle size={13} className="mt-0.5 shrink-0" aria-hidden />
          <span>{phase.kind === "silent" && phase.why ? `${phase.why} ` : ""}Playing with captions only.</span>
          {phase.kind === "silent" && phase.retry && (
            <button
              type="button"
              onClick={() => {
                setSkip(false);
                setAttempt((a) => a + 1);
              }}
              className="font-semibold text-indigo-300 underline-offset-2 hover:underline"
            >
              Make the voice-over
            </button>
          )}
        </p>
      )}
    </div>
  );
}

/** What stands where the video will be while the voice-over is being made. */
function Preparing({ phase, onSkip }: { phase: Phase; onSkip: () => void }) {
  const building = phase.kind === "building";
  const pct = building && phase.total > 0 ? Math.round((phase.done / phase.total) * 100) : 0;
  return (
    <Card className="overflow-hidden">
      <div data-testid="video-preparing" className="grid aspect-video place-items-center px-6 text-center">
        <div className="w-full max-w-sm">
          <Loader2 size={26} className="mx-auto animate-spin text-indigo-300" aria-hidden />
          <p className="mt-3 text-base font-semibold text-white">{building ? "Making the voice-over" : "Opening the lesson"}</p>
          {building && (
            <>
              <div role="progressbar" aria-valuemin={0} aria-valuemax={phase.total} aria-valuenow={phase.done} aria-label="Voice-over progress" className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/10">
                <div className="h-full rounded-full bg-indigo-400 transition-[width] duration-500" style={{ width: `${Math.max(4, pct)}%` }} />
              </div>
              <p className="mt-2 text-xs text-slate-400">
                {phase.done} of {phase.total} lines. This happens once; the voice-over is saved for next time.
              </p>
              <button type="button" onClick={onSkip} className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-3.5 text-xs font-semibold text-slate-200 transition hover:bg-white/10">
                <Play size={13} fill="currentColor" aria-hidden /> Play without the voice
              </button>
            </>
          )}
        </div>
      </div>
    </Card>
  );
}

/** The picture shown before the first play: the title on the video's own background. */
function Poster({ lesson }: { lesson: Lesson }) {
  // sizes are fractions of the poster's own width (container query units), so it scales with the player
  const u = (px: number) => `${((px / WIDTH) * 100).toFixed(3)}cqw`;
  return (
    <div style={{ width: "100%", height: "100%", containerType: "inline-size" }}>
      <div style={{ width: "100%", height: "100%", position: "relative", overflow: "hidden", background: "#070a14", color: "#fff", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", padding: `0 ${u(60)}` }}>
        <div style={{ position: "absolute", inset: 0, background: "radial-gradient(60% 70% at 20% 10%, rgba(99,102,241,0.34), transparent 65%), radial-gradient(55% 65% at 88% 95%, rgba(168,85,247,0.24), transparent 65%)" }} />
        <div style={{ position: "relative", fontSize: u(18), letterSpacing: u(5), textTransform: "uppercase", color: "#a5b4fc", fontWeight: 600 }}>Lesson</div>
        <div style={{ position: "relative", marginTop: u(14), fontSize: u(60), lineHeight: 1.1, fontWeight: 800, letterSpacing: u(-1.2) }}>{lesson.title}</div>
        <div style={{ position: "relative", marginTop: u(34), width: u(84), height: u(84), borderRadius: 999, background: "rgba(99,102,241,0.92)", display: "grid", placeItems: "center", boxShadow: "0 12px 40px rgba(99,102,241,0.5)" }}>
          <svg style={{ width: u(36), height: u(36) }} viewBox="0 0 24 24" fill="#fff" aria-hidden>
            <path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5Z" />
          </svg>
        </div>
      </div>
    </div>
  );
}
