"use client";

import { Mic, MicOff } from "lucide-react";
import type { TurnMode } from "@/lib/interviewTypes";
import type { MicStatus } from "./hooks/useMicStream";

const SEGMENTS: { id: TurnMode; label: string; hint: string }[] = [
  { id: "auto", label: "Auto", hint: "The turn ends when you pause" },
  { id: "ptt", label: "Hold", hint: "Hold Space to talk" },
];

/**
 * The microphone group: a level ring around the mic button (a click mutes), and one Auto | Hold control.
 * Keys are handled by the room (Space to talk in Hold mode, M to mute); this only shows them.
 */
export function MicControl({
  level,
  muted,
  status,
  error,
  mode,
  holding,
  disabled,
  onMode,
  onToggleMute,
  onRetry,
  onHold,
}: {
  level: number;
  muted: boolean;
  status: MicStatus;
  error: string | null;
  mode: TurnMode;
  holding: boolean;
  disabled: boolean;
  onMode: (m: TurnMode) => void;
  onToggleMute: () => void;
  onRetry: () => void;
  onHold: (down: boolean) => void;
}) {
  const r = 24;
  const c = 2 * Math.PI * r;
  const live = status === "live";
  const shown = live && !muted ? level : 0;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-4">
        <button
          type="button"
          onClick={onToggleMute}
          disabled={!live}
          aria-pressed={muted}
          aria-label={muted ? "Unmute microphone (M)" : "Mute microphone (M)"}
          title={muted ? "Unmute (M)" : "Mute (M)"}
          className="relative grid h-14 w-14 shrink-0 place-items-center rounded-full border border-white/10 bg-white/[0.04] text-slate-200 transition hover:bg-white/[0.08] disabled:opacity-40"
        >
          <svg className="absolute inset-0" viewBox="0 0 56 56" aria-hidden>
            <circle cx="28" cy="28" r={r} fill="none" stroke="currentColor" strokeOpacity="0.12" strokeWidth="3" />
            <circle cx="28" cy="28" r={r} fill="none" stroke="rgb(var(--c-emerald-400))" strokeWidth="3" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - shown)} transform="rotate(-90 28 28)" />
          </svg>
          {muted || !live ? <MicOff size={20} className="text-rose-300" /> : <Mic size={20} />}
        </button>

        <div className="min-w-0 flex-1">
          <div role="group" aria-label="Turn taking" className="inline-flex rounded-lg border border-white/10 bg-white/[0.03] p-0.5">
            {SEGMENTS.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => onMode(s.id)}
                aria-pressed={mode === s.id}
                title={s.hint}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${mode === s.id ? "bg-indigo-500/25 text-white" : "text-slate-400 hover:text-white"}`}
              >
                {s.label}
              </button>
            ))}
          </div>
          <p className="mt-1.5 text-[11px] text-slate-500">{mode === "ptt" ? "Hold Space (or the button) while you talk" : muted ? "Muted. Press M to talk again" : "Just talk. The turn ends when you pause"}</p>
        </div>
      </div>

      {mode === "ptt" && (
        <button
          type="button"
          disabled={disabled || !live || muted}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            onHold(true);
          }}
          onPointerUp={() => onHold(false)}
          onPointerCancel={() => onHold(false)}
          className={`rounded-xl border px-4 py-3 text-sm font-semibold transition select-none disabled:opacity-40 ${holding ? "border-emerald-400/60 bg-emerald-500/20 text-white" : "border-white/10 bg-white/[0.04] text-slate-200 hover:bg-white/[0.08]"}`}
        >
          {holding ? "Release to send" : "Hold to talk (Space)"}
        </button>
      )}

      {error && (
        <div role="alert" className="rounded-lg border border-rose-400/30 bg-rose-500/10 p-3 text-xs text-rose-200">
          <p>{error}</p>
          <button type="button" onClick={onRetry} className="mt-2 rounded-md border border-rose-300/40 px-2.5 py-1 font-semibold hover:bg-rose-500/20">
            Retry
          </button>
        </div>
      )}
    </div>
  );
}
