"use client";

// The state of the voice engine as one block: not set up (with the Set up button), setting up (a progress bar with the
// step it is on), starting, ready (with the model names) or in trouble (with what to press). The same file serves the
// hub and any page that needs the engine; the room has its own slimmer line (EngineLine).

import { useState } from "react";
import { AlertTriangle, Check, ChevronDown, ChevronRight, Download, Loader2, Mic, RotateCw } from "lucide-react";
import type { VoiceStatus } from "@/lib/voiceEngine";
import { STEP_LABEL } from "@/lib/voiceSetupParse";

const button = "inline-flex h-9 items-center gap-2 rounded-lg px-4 text-sm font-semibold transition";
const primary = `${button} bg-gradient-to-r from-indigo-500 to-violet-600 text-onaccent hover:brightness-110`;
const quiet = `${button} border border-white/10 bg-white/[0.04] text-slate-200 hover:bg-white/[0.08]`;

export function EnginePill({ engine, onSetup, onRestart }: { engine: VoiceStatus | null; onSetup: () => void; onRestart: () => void }) {
  const [details, setDetails] = useState(false);

  if (engine === null) {
    return (
      <p className="flex items-center gap-2 text-sm text-slate-400">
        <Loader2 size={15} className="animate-spin" aria-hidden /> Checking the voice engine…
      </p>
    );
  }

  if (engine.state === "ready") {
    const gpu = engine.stt?.device === "cuda" || engine.stt?.device === "vulkan";
    const names = [engine.stt?.model, engine.tts ? engine.tts.engine.replace(/^./, (c) => c.toUpperCase()) : null, gpu ? "GPU" : "CPU"].filter(Boolean).join(" · ");
    return (
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-emerald-300">
        <Check size={15} aria-hidden /> Voice engine ready <span className="text-slate-500">· {names}</span>
      </p>
    );
  }

  if (engine.state === "starting") {
    return (
      <p role="status" className="flex items-center gap-2 text-sm text-slate-300">
        <Loader2 size={15} className="animate-spin" aria-hidden /> {engine.detail}
      </p>
    );
  }

  if (engine.state === "setting-up") {
    const s = engine.setup;
    const pct = Math.round(s?.pct ?? 0);
    return (
      <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4" role="status" aria-live="polite">
        <div className="flex items-center justify-between gap-3 text-sm">
          <span className="flex items-center gap-2 font-semibold text-white">
            <Loader2 size={15} className="animate-spin text-indigo-300" aria-hidden /> Setting up the voice engine
          </span>
          <span className="tabular-nums text-slate-300">{pct}%</span>
        </div>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/[0.08]" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label="Voice engine setup">
          <div className="h-full rounded-full bg-gradient-to-r from-indigo-400 to-violet-500 transition-[width] duration-500" style={{ width: `${Math.max(3, pct)}%` }} />
        </div>
        <p className="mt-2 text-xs text-slate-300">{s?.step ? STEP_LABEL[s.step] : "Starting"}</p>
        {s?.message && <p className="truncate text-[11px] text-slate-500">{s.message}</p>}
        <p className="mt-2 text-[11px] text-slate-500">This runs once. You can leave this page; it carries on.</p>
        {s && s.log.length > 0 && (
          <>
            <button type="button" onClick={() => setDetails((d) => !d)} aria-expanded={details} className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-slate-400 hover:text-white">
              {details ? <ChevronDown size={12} /> : <ChevronRight size={12} />} Details
            </button>
            {details && <pre className="mt-1 max-h-32 overflow-auto rounded-lg bg-black/30 p-2 text-[10px] leading-snug text-slate-400">{s.log.join("\n")}</pre>}
          </>
        )}
      </div>
    );
  }

  if (engine.state === "not-set-up") {
    return (
      <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
        <div className="flex items-start gap-3">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-indigo-500/15 text-indigo-200">
            <Mic size={18} aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-white">The voice engine is not set up yet</p>
            <p className="mt-0.5 text-xs text-slate-400">One click installs it and downloads about 700 MB of speech models, then tests the speed of this PC. It takes a few minutes and needs the internet this one time. After that it works offline.</p>
            <button type="button" onClick={onSetup} className={`${primary} mt-3`}>
              <Download size={15} aria-hidden /> Set up voice engine
            </button>
          </div>
        </div>
      </div>
    );
  }

  // error: either the setup failed (set up again) or the engine stopped (restart it)
  const failedSetup = !!engine.setup?.error;
  return (
    <div className="rounded-xl border border-amber-400/30 bg-amber-500/10 p-4" role="alert">
      <p className="flex items-start gap-2 text-sm text-amber-100">
        <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden /> <span className="min-w-0">{engine.setup?.error ?? engine.detail}</span>
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {failedSetup ? (
          <button type="button" onClick={onSetup} className={primary}>
            <RotateCw size={15} aria-hidden /> Set up again
          </button>
        ) : (
          <>
            <button type="button" onClick={onRestart} className={primary}>
              <RotateCw size={15} aria-hidden /> Restart
            </button>
            <button type="button" onClick={onSetup} className={quiet} title="Repairs the installation; skips what is already fine">
              Set up again
            </button>
          </>
        )}
      </div>
      {failedSetup && engine.setup && engine.setup.log.length > 0 && (
        <>
          <button type="button" onClick={() => setDetails((d) => !d)} aria-expanded={details} className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-amber-200/80 hover:text-white">
            {details ? <ChevronDown size={12} /> : <ChevronRight size={12} />} Details
          </button>
          {details && <pre className="mt-1 max-h-32 overflow-auto rounded-lg bg-black/30 p-2 text-[10px] leading-snug text-slate-300">{engine.setup.log.join("\n")}</pre>}
        </>
      )}
    </div>
  );
}
