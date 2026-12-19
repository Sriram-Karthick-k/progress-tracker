"use client";

// The DSA round's editor: the shared code editor (components/CodeEditor.tsx) with a language picker and a collapsed strip
// with the problem as the interviewer put it. It only reports changes; the room saves them.

import { useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { CodeEditor } from "@/components/CodeEditor";

export const LANGUAGES = [
  { id: "java", label: "Java" },
  { id: "python", label: "Python" },
  { id: "javascript", label: "JavaScript" },
  { id: "cpp", label: "C++" },
] as const;

type Id = (typeof LANGUAGES)[number]["id"];

export function CodeWorkspace({
  initial,
  problem,
  readOnly,
  onChange,
}: {
  initial: { content: string; language: string | null };
  /** The problem in the interviewer's own words, to look at again. */
  problem: string;
  readOnly: boolean;
  onChange: (content: string, language: string) => void;
}) {
  const [content, setContent] = useState(initial.content);
  const [language, setLanguage] = useState<Id>(() => LANGUAGES.find((l) => l.id === initial.language)?.id ?? "java");
  const [showProblem, setShowProblem] = useState(false);

  function type(next: string) {
    setContent(next);
    onChange(next, language);
  }

  function pick(id: Id) {
    setLanguage(id);
    onChange(content, id);
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center justify-between gap-3 border-b border-white/10 px-3 py-2">
        <label className="flex items-center gap-2 text-xs font-semibold text-slate-400">
          Language
          <select value={language} onChange={(e) => pick(e.target.value as Id)} className="rounded-md border border-white/10 bg-slate-900 px-2 py-1 text-xs text-slate-200 focus:border-indigo-400/60 focus:outline-none">
            {LANGUAGES.map((l) => (
              <option key={l.id} value={l.id}>
                {l.label}
              </option>
            ))}
          </select>
        </label>
        <button type="button" onClick={() => setShowProblem((s) => !s)} aria-expanded={showProblem} className="flex items-center gap-1 text-xs font-semibold text-slate-400 transition hover:text-white">
          {showProblem ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          Problem as asked
        </button>
      </div>
      {showProblem && (
        <p className="max-h-40 overflow-y-auto border-b border-white/10 bg-white/[0.02] px-4 py-3 text-sm leading-relaxed text-slate-300">
          {problem || "The interviewer has not presented the problem yet."}
        </p>
      )}
      <div className="min-h-0 flex-1">
        <CodeEditor value={content} onChange={type} language={language} readOnly={readOnly} ariaLabel="Code editor" placeholder="// Write your solution here" />
      </div>
    </div>
  );
}
