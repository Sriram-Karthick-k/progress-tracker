"use client";

// The HLD round's board: an Excalidraw canvas for the diagram and a box for notes (requirements, numbers, API). The
// scene is saved as JSON; the interviewer is told about it in words (lib/interviewScene.ts). It only reports changes.

import { useRef, useState } from "react";
import dynamic from "next/dynamic";
import { ChevronDown, ChevronRight, Loader2 } from "lucide-react";

const Canvas = dynamic(() => import("./WhiteboardCanvas"), {
  ssr: false,
  loading: () => (
    <div className="grid h-full place-items-center text-sm text-slate-500">
      <span className="inline-flex items-center gap-2">
        <Loader2 size={16} className="animate-spin" aria-hidden /> Opening the whiteboard…
      </span>
    </div>
  ),
});

export function WhiteboardWorkspace({
  initial,
  problem,
  readOnly,
  onChange,
  hideQuestion,
}: {
  initial: { content: string; text: string };
  /** The question in the interviewer's own words, to look at again. */
  problem: string;
  readOnly: boolean;
  onChange: (scene: string, notes: string) => void;
  /** The page already shows the question (a practice task), so its own "Question as asked" is left out. */
  hideQuestion?: boolean;
}) {
  const [notes, setNotes] = useState(initial.text);
  const [showQuestion, setShowQuestion] = useState(false);
  const [showNotes, setShowNotes] = useState(initial.text.trim().length > 0);
  const scene = useRef(initial.content);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center justify-between gap-3 border-b border-white/10 px-3 py-2">
        <button type="button" onClick={() => setShowNotes((s) => !s)} aria-expanded={showNotes} className="flex items-center gap-1 text-xs font-semibold text-slate-400 transition hover:text-white">
          {showNotes ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          Notes
        </button>
        {!hideQuestion && (
          <button type="button" onClick={() => setShowQuestion((s) => !s)} aria-expanded={showQuestion} className="flex items-center gap-1 text-xs font-semibold text-slate-400 transition hover:text-white">
            {showQuestion ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            Question as asked
          </button>
        )}
      </div>
      {!hideQuestion && showQuestion && <p className="max-h-40 overflow-y-auto border-b border-white/10 bg-white/[0.02] px-4 py-3 text-sm leading-relaxed text-slate-300">{problem || "The interviewer has not asked the question yet."}</p>}
      {showNotes && (
        <textarea
          value={notes}
          readOnly={readOnly}
          onChange={(e) => {
            setNotes(e.target.value);
            onChange(scene.current, e.target.value);
          }}
          rows={5}
          spellCheck={false}
          aria-label="Notes"
          placeholder="Requirements, numbers (users, requests per second, storage), API sketch…"
          className="w-full resize-y border-b border-white/10 bg-transparent p-3 font-mono text-[13px] leading-relaxed text-slate-200 outline-none placeholder:text-slate-600"
        />
      )}
      <div className="min-h-0 flex-1" aria-label="Whiteboard">
        <Canvas
          scene={initial.content}
          readOnly={readOnly}
          onScene={(json) => {
            // the canvas also reports scrolling and selecting; only a change of the drawing counts, and only while the round runs
            if (readOnly || json === scene.current) return;
            scene.current = json;
            onChange(json, notes);
          }}
        />
      </div>
    </div>
  );
}
