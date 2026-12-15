"use client";

// The DSA round's editor: CodeMirror 6 with a language picker, coloured from the app's theme variables (so every theme
// works), and a collapsed strip with the problem as the interviewer put it. It only reports changes; the room saves them.

import { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { Compartment, EditorState } from "@codemirror/state";
import { EditorView, drawSelection, highlightActiveLine, highlightActiveLineGutter, keymap, lineNumbers, placeholder } from "@codemirror/view";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { HighlightStyle, bracketMatching, indentOnInput, syntaxHighlighting } from "@codemirror/language";
import { tags as t } from "@lezer/highlight";
import { java } from "@codemirror/lang-java";
import { python } from "@codemirror/lang-python";
import { javascript } from "@codemirror/lang-javascript";
import { cpp } from "@codemirror/lang-cpp";

export const LANGUAGES = [
  { id: "java", label: "Java", ext: () => java() },
  { id: "python", label: "Python", ext: () => python() },
  { id: "javascript", label: "JavaScript", ext: () => javascript() },
  { id: "cpp", label: "C++", ext: () => cpp() },
] as const;

const v = (name: string, alpha?: number) => `rgb(var(--c-${name})${alpha === undefined ? "" : ` / ${alpha}`})`;

const theme = EditorView.theme({
  "&": { height: "100%", fontSize: "13.5px", backgroundColor: "transparent", color: v("slate-200") },
  "&.cm-focused": { outline: "none" },
  ".cm-scroller": { overflow: "auto", lineHeight: "1.55", fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" },
  ".cm-content": { caretColor: v("indigo-300"), padding: "12px 0" },
  ".cm-cursor": { borderLeftColor: v("indigo-300") },
  ".cm-gutters": { backgroundColor: "transparent", color: v("slate-500"), border: "none" },
  ".cm-activeLine": { backgroundColor: v("white", 0.04) },
  ".cm-activeLineGutter": { backgroundColor: "transparent", color: v("slate-300") },
  ".cm-selectionBackground, &.cm-focused .cm-selectionBackground, .cm-content ::selection": { backgroundColor: v("indigo-500", 0.35) },
  ".cm-placeholder": { color: v("slate-600") },
  "&.cm-focused .cm-matchingBracket": { backgroundColor: v("indigo-500", 0.3), outline: "none" },
});

const highlight = syntaxHighlighting(
  HighlightStyle.define([
    { tag: [t.keyword, t.modifier, t.controlKeyword, t.operatorKeyword], color: v("violet-300") },
    { tag: [t.string, t.special(t.string), t.regexp], color: v("emerald-300") },
    { tag: [t.number, t.bool, t.null, t.atom], color: v("amber-300") },
    { tag: [t.comment, t.lineComment, t.blockComment], color: v("slate-500"), fontStyle: "italic" },
    { tag: [t.typeName, t.className, t.namespace], color: v("sky-300") },
    { tag: [t.function(t.variableName), t.function(t.propertyName), t.definition(t.variableName)], color: v("indigo-300") },
    { tag: [t.operator, t.punctuation, t.bracket], color: v("slate-400") },
    { tag: [t.meta, t.annotation], color: v("orange-300") },
  ]),
);

const langExt = (id: string) => (LANGUAGES.find((l) => l.id === id) ?? LANGUAGES[0]).ext();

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
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const lang = useRef(new Compartment());
  const edit = useRef(new Compartment());
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const [language, setLanguage] = useState<string>(initial.language && LANGUAGES.some((l) => l.id === initial.language) ? initial.language : "java");
  const languageRef = useRef(language);
  languageRef.current = language;
  const [showProblem, setShowProblem] = useState(false);

  useEffect(() => {
    if (!host.current) return;
    const state = EditorState.create({
      doc: initial.content,
      extensions: [
        lineNumbers(),
        highlightActiveLineGutter(),
        highlightActiveLine(),
        drawSelection(),
        history(),
        indentOnInput(),
        bracketMatching(),
        EditorState.tabSize.of(4),
        keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab]),
        placeholder("// Write your solution here"),
        theme,
        highlight,
        lang.current.of(langExt(languageRef.current)),
        edit.current.of([EditorState.readOnly.of(readOnly), EditorView.editable.of(!readOnly)]),
        EditorView.updateListener.of((u) => {
          if (u.docChanged) onChangeRef.current(u.state.doc.toString(), languageRef.current);
        }),
      ],
    });
    view.current = new EditorView({ state, parent: host.current });
    return () => {
      view.current?.destroy();
      view.current = null;
    };
    // the editor is created once; later changes go through the compartments below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    view.current?.dispatch({ effects: lang.current.reconfigure(langExt(language)) });
  }, [language]);

  useEffect(() => {
    view.current?.dispatch({ effects: edit.current.reconfigure([EditorState.readOnly.of(readOnly), EditorView.editable.of(!readOnly)]) });
  }, [readOnly]);

  function pick(id: string) {
    setLanguage(id);
    languageRef.current = id;
    onChangeRef.current(view.current?.state.doc.toString() ?? "", id);
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center justify-between gap-3 border-b border-white/10 px-3 py-2">
        <label className="flex items-center gap-2 text-xs font-semibold text-slate-400">
          Language
          <select value={language} onChange={(e) => pick(e.target.value)} className="rounded-md border border-white/10 bg-slate-900 px-2 py-1 text-xs text-slate-200 focus:border-indigo-400/60 focus:outline-none">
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
      <div ref={host} className="min-h-0 flex-1" aria-label="Code editor" />
    </div>
  );
}
