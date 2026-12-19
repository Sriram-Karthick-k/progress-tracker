"use client";

// The LLD round's sketchpad: Markdown notes on one side and the class diagram drawn from the ```mermaid block on the other.
// It only reports changes; the room saves them. The interviewer reads the text as written.

import { useState } from "react";
import { ChevronDown, ChevronRight, Wand2 } from "lucide-react";
import { SKETCH_STARTER, diagramOf } from "@/lib/interviewSketch";
import { CodeEditor } from "@/components/CodeEditor";
import { useDiagram } from "./useDiagram";

export function DesignWorkspace({ initial, problem, readOnly, onChange, hideQuestion }: { initial: string; problem: string; readOnly: boolean; onChange: (content: string) => void; /** The page already shows the question (a practice task), so its own "Question as asked" is left out. */ hideQuestion?: boolean }) {
  const [text, setText] = useState(initial);
  const [showQuestion, setShowQuestion] = useState(false);
  const [tab, setTab] = useState<"write" | "diagram">("write");
  const code = diagramOf(text);
  const { drawn, error } = useDiagram(code);

  function set(next: string) {
    setText(next);
    onChange(next);
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center justify-between gap-3 border-b border-white/10 px-3 py-2">
        <div className="flex rounded-lg border border-white/10 bg-white/[0.03] p-0.5 xl:hidden" role="tablist" aria-label="Sketch">
          {(["write", "diagram"] as const).map((t) => (
            <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={`rounded-md px-3 py-1 text-xs font-semibold ${tab === t ? "bg-indigo-500/25 text-white" : "text-slate-400"}`}>
              {t === "write" ? "Notes" : "Diagram"}
            </button>
          ))}
        </div>
        <span className="hidden text-xs font-semibold text-slate-400 xl:inline">Notes and class sketch</span>
        {!hideQuestion && (
          <button type="button" onClick={() => setShowQuestion((s) => !s)} aria-expanded={showQuestion} className="flex items-center gap-1 text-xs font-semibold text-slate-400 transition hover:text-white">
            {showQuestion ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            Question as asked
          </button>
        )}
      </div>
      {!hideQuestion && showQuestion && <p className="max-h-40 overflow-y-auto border-b border-white/10 bg-white/[0.02] px-4 py-3 text-sm leading-relaxed text-slate-300">{problem || "The interviewer has not asked the question yet."}</p>}

      <div className="flex min-h-0 flex-1 flex-col xl:flex-row xl:divide-x xl:divide-white/10">
        <div className={`${tab === "write" ? "flex" : "hidden"} min-h-0 min-w-0 flex-1 flex-col xl:flex`}>
          <div className="min-h-0 w-full flex-1">
            <CodeEditor
              value={text}
              readOnly={readOnly}
              onChange={set}
              language="markdown"
              ariaLabel="Notes and class sketch"
              placeholder={"Write requirements, entities and your design here.\nPut a class diagram in a ```mermaid block and it is drawn next to it."}
            />
          </div>
          {!text.trim() && !readOnly && (
            <button type="button" onClick={() => set(SKETCH_STARTER)} className="mx-4 mb-4 inline-flex w-fit items-center gap-2 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-semibold text-slate-300 hover:bg-white/[0.08]">
              <Wand2 size={14} aria-hidden /> Start from a template
            </button>
          )}
        </div>

        <div className={`${tab === "diagram" ? "flex" : "hidden"} min-h-[14rem] min-w-0 flex-1 flex-col overflow-auto xl:flex`} aria-label="Diagram">
          {drawn && "svg" in drawn ? (
            <div className={`p-4 [&_svg]:mx-auto [&_svg]:h-auto [&_svg]:max-w-full ${error ? "opacity-50" : ""}`} dangerouslySetInnerHTML={{ __html: drawn.svg }} />
          ) : (
            <p className="m-auto max-w-xs p-6 text-center text-sm text-slate-500">{code ? (error ? "" : "Drawing…") : "Your class diagram shows up here. Write it in a mermaid block (classDiagram) next to your notes."}</p>
          )}
          {error && (
            <p role="status" className="sticky bottom-0 mt-auto border-t border-amber-400/20 bg-amber-500/10 px-4 py-2 text-xs text-amber-200">
              The diagram has a mistake{drawn ? ", so the last good drawing is shown" : ""}. {error}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
