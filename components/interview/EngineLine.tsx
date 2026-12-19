"use client";

import { Check, Loader2, RotateCw } from "lucide-react";
import type { VoiceStatus } from "@/lib/voiceEngine";

/** One line about the speech engine: ready (and on what), starting, or what went wrong with a Restart button. */
export function EngineLine({ engine, onRestart }: { engine: VoiceStatus | null; onRestart: () => void }) {
  if (engine?.state === "ready") {
    const gpu = engine.stt?.device === "cuda" || engine.stt?.device === "vulkan";
    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-emerald-300">
        <Check size={14} aria-hidden /> Speech engine ready <span className="text-slate-500">· {gpu ? "GPU" : "CPU"}</span>
      </span>
    );
  }
  if (engine === null || engine.state === "starting") {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-slate-300">
        <Loader2 size={14} className="animate-spin" aria-hidden /> {engine?.detail ?? "Checking the speech engine…"}
      </span>
    );
  }
  return (
    <span className="flex flex-wrap items-center gap-2 text-xs text-amber-200">
      <span className="min-w-0">{engine.detail}</span>
      {engine.state === "error" && (
        <button type="button" onClick={onRestart} className="inline-flex items-center gap-1.5 rounded-md border border-amber-300/40 px-2 py-1 font-semibold hover:bg-amber-500/20">
          <RotateCw size={12} aria-hidden /> Restart
        </button>
      )}
    </span>
  );
}
