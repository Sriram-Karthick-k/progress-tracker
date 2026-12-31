"use client";

import { ScrollText } from "lucide-react";
import { replyInProgress, ringFraction, type LiveState } from "@/lib/interview/interviewLive";
import { INTERVIEWER_NAMES, type Persona, type TurnMode } from "@/lib/interview/interviewTypes";
import type { MicStatus } from "./hooks/useMicStream";
import { useSaid } from "./hooks/useSaid";
import { Captions } from "./Captions";
import { LiveEmotionChip } from "./LiveEmotionChip";
import { MicControl } from "./MicControl";
import { Orb } from "./Orb";
import { QuickActions } from "./QuickActions";
import { TranscriptDrawer, type TranscriptLine } from "./TranscriptDrawer";
import { Button } from "@/components/ui";

const PERSONA_LINE: Record<Persona, string> = { friendly: "Friendly interviewer", neutral: "Neutral interviewer", tough: "Tough interviewer" };

/**
 * Everything on the interviewer's side of the room: the orb, who is talking, the captions, the microphone group,
 * the three quick actions and the transcript. It only shows state and reports clicks; the room decides what they do.
 */
export function InterviewerPanel({
  persona,
  name: nameOverride,
  role,
  quickLabels,
  live,
  captionsShown,
  revealEmotion,
  large = false,
  outputLevel,
  progress,
  mic,
  turnMode,
  holding,
  hintsUsed,
  lines,
  drawerOpen,
  disabled,
  onDrawer,
  onMode,
  onToggleMute,
  onRetryMic,
  onHold,
  onHint,
  onRepeat,
  onThink,
  onType,
  openTyping,
  onRetryReply,
  speechError,
  onRetrySpeech,
}: {
  persona: Persona;
  /** Another name and a line under it, for a partner who is not one of the three interviewers (English practice). */
  name?: string;
  role?: string;
  /** Other names for Hint, Repeat and "I need a minute". */
  quickLabels?: { hint?: string; repeat?: string; think?: string };
  live: LiveState;
  captionsShown: boolean;
  /** The setting "reveal emotions" is "live": a small chip guesses how my words sounded. */
  revealEmotion: boolean;
  /** Bigger captions, for a round with no workspace. */
  large?: boolean;
  outputLevel: () => number;
  /** How much of the sentence being said has been heard (0 to 1): the words are shown as far as the voice has got. */
  progress: () => number;
  mic: { level: number; muted: boolean; status: MicStatus; error: string | null };
  turnMode: TurnMode;
  holding: boolean;
  hintsUsed: number;
  lines: TranscriptLine[];
  drawerOpen: boolean;
  /** The round is paused or not yet started: nothing can be said or asked. */
  disabled: boolean;
  onDrawer: (open: boolean) => void;
  onMode: (m: TurnMode) => void;
  onToggleMute: () => void;
  onRetryMic: () => void;
  onHold: (down: boolean) => void;
  onHint: () => void;
  onRepeat: () => void;
  onThink: () => void;
  onType: (text: string) => void;
  /** Raise to open the typing box. */
  openTyping?: number;
  onRetryReply: () => void;
  /** The speech engine gave up on connecting. */
  speechError: string | null;
  onRetrySpeech: () => void;
}) {
  const name = nameOverride ?? INTERVIEWER_NAMES[persona];
  const said = useSaid(live, progress); // the interviewer's reply so far, word by word with the voice
  const status = live.mode === "thinking" ? "Thinking…" : live.mode === "speaking" ? "Speaking" : live.mode === "listening" ? (live.me.speaking ? "Listening to you" : "Your turn") : "Paused";

  // the level of my own voice follows the microphone; the interviewer's follows what is playing
  const level = () => (live.mode === "listening" && !mic.muted ? mic.level : outputLevel());

  return (
    <aside className="relative flex min-h-0 flex-1 flex-col gap-5 rounded-2xl border border-white/10 bg-white/[0.03] p-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-white">{name}</h2>
          <p className="text-2xs text-slate-500">{role ?? PERSONA_LINE[persona]}</p>
        </div>
        <Button size="sm" onClick={() => onDrawer(true)} title="Open the transcript (T)">
          <ScrollText size={14} aria-hidden />
          Transcript
          <kbd className="rounded bg-white/[0.08] px-1 text-2xs text-slate-400">T</kbd>
        </Button>
      </div>

      <Orb mode={live.mode} level={level} label={status} />

      <Captions name={name} interviewer={said} me={live.captions.me} meOpen={live.me.speaking} ring={ringFraction(live)} shown={captionsShown} large={large} />
      {revealEmotion && <LiveEmotionChip text={live.captions.me} />}

      {live.error && (
        <div role="alert" className="rounded-lg border border-amber-400/30 bg-amber-500/10 p-3 text-xs text-amber-100">
          <p>{live.error}</p>
          <Button variant="ghost" size="sm" onClick={onRetryReply} className="mt-2">
            Try again
          </Button>
        </div>
      )}

      {speechError && (
        <div role="alert" className="rounded-lg border border-rose-400/30 bg-rose-500/10 p-3 text-xs text-rose-200">
          <p>{speechError}</p>
          <Button variant="danger" size="sm" onClick={onRetrySpeech} className="mt-2">
            Retry
          </Button>
        </div>
      )}

      <div className="space-y-4 border-t border-white/10 pt-4">
        <MicControl level={mic.level} muted={mic.muted} status={mic.status} error={mic.error} mode={turnMode} holding={holding} disabled={disabled} onMode={onMode} onToggleMute={onToggleMute} onRetry={onRetryMic} onHold={onHold} />
        <QuickActions labels={quickLabels} disabled={disabled} hintsUsed={hintsUsed} onHint={onHint} onRepeat={onRepeat} onThink={onThink} onType={onType} openTyping={openTyping} />
      </div>

      <TranscriptDrawer open={drawerOpen} onClose={() => onDrawer(false)} lines={lines} live={{ interviewer: replyInProgress(live) ? said : null, me: live.me.speaking ? live.captions.me : "" }} name={name} />
    </aside>
  );
}
