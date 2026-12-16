"use client";

// What is being said right now: the interviewer's reply so far, growing word by word with the voice (the panel works
// the words out from the audio position), and my words as they appear phrase by phrase. My words lag by about one
// phrase (the speech is recognised after each pause), which the lobby explains once.

import { useEffect, useRef } from "react";

/** A small ring that fills while I pause, up to my patience: the turn ends when it is full. */
function StillListening({ fraction }: { fraction: number }) {
  const r = 7;
  const c = 2 * Math.PI * r;
  return (
    <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-400" title="The turn ends when this fills up. Speak again to keep it open.">
      <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden>
        <circle cx="9" cy="9" r={r} fill="none" stroke="currentColor" strokeOpacity="0.2" strokeWidth="2" />
        <circle cx="9" cy="9" r={r} fill="none" stroke="rgb(var(--c-emerald-400))" strokeWidth="2" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - fraction)} transform="rotate(-90 9 9)" style={{ transition: "stroke-dashoffset 0.4s linear" }} />
      </svg>
      still listening
    </span>
  );
}

export function Captions({
  name,
  interviewer,
  me,
  meOpen,
  ring,
  shown,
  large = false,
}: {
  name: string;
  interviewer: string;
  me: string;
  meOpen: boolean;
  ring: number;
  shown: boolean;
  /** No workspace beside the captions (the final interview): the words get the room. */
  large?: boolean;
}) {
  // a long reply grows past the panel: keep the newest words in view
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [interviewer, me]);

  return (
    <div ref={box} className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-1">
      <div>
        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">{name}</p>
        <p aria-live="polite" className={`mt-1 ${large ? "text-2xl" : "text-lg"} leading-snug text-white`}>
          {shown ? interviewer || <span className="text-slate-500">…</span> : <span className="text-slate-500">Captions are off. Turn them on in Settings.</span>}
        </p>
      </div>
      <div>
        <div className="flex items-center gap-3">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">You</p>
          {meOpen && ring > 0 && <StillListening fraction={ring} />}
        </div>
        <p className={`mt-1 ${large ? "text-lg" : "text-base"} leading-snug text-slate-300`}>{shown ? me || <span className="text-slate-600">{meOpen ? "…" : ""}</span> : null}</p>
      </div>
    </div>
  );
}
