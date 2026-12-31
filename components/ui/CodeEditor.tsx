"use client";

// The one code editor of the app (CodeMirror 6): SQL practice, the DSA and LLD interview rounds and the notebook all use it.
// Plain text with colours and helpers that make typing code easier, and nothing else: brackets and quotes close themselves
// (and are skipped over when typed again), Enter keeps the indent, Tab indents, Ctrl+/ comments a line, the matching bracket
// lights up, undo/redo work. There is no suggestion popup and the phone keyboard's autocorrect is switched off.
// Coloured from the app's theme variables, so every theme works.
//
// Controlled like a textarea: `value` in, `onChange(text)` out for what the person types. Setting a `value` that differs from
// the text (another task, a note changed on disk) replaces the text without calling `onChange`.

import { useEffect, useRef } from "react";
import { Annotation, Compartment, EditorState, Prec } from "@codemirror/state";
import { EditorView, drawSelection, highlightActiveLine, highlightActiveLineGutter, keymap, lineNumbers, placeholder as placeholderText } from "@codemirror/view";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { HighlightStyle, LanguageDescription, bracketMatching, indentOnInput, syntaxHighlighting } from "@codemirror/language";
import { closeBrackets, closeBracketsKeymap } from "@codemirror/autocomplete";
import { tags as t } from "@lezer/highlight";
import { java } from "@codemirror/lang-java";
import { python } from "@codemirror/lang-python";
import { javascript } from "@codemirror/lang-javascript";
import { cpp } from "@codemirror/lang-cpp";
import { MySQL, sql } from "@codemirror/lang-sql";
import { markdown } from "@codemirror/lang-markdown";

export type CodeLanguage = "sql" | "markdown" | "java" | "python" | "javascript" | "cpp";

/** Code blocks inside Markdown are coloured too: ```sql, ```java, ```python, ```js and ```cpp. */
const FENCES = [
  LanguageDescription.of({ name: "SQL", alias: ["sql", "mysql"], load: async () => sql({ dialect: MySQL }) }),
  LanguageDescription.of({ name: "Java", alias: ["java"], load: async () => java() }),
  LanguageDescription.of({ name: "Python", alias: ["python", "py"], load: async () => python() }),
  LanguageDescription.of({ name: "JavaScript", alias: ["javascript", "js", "jsx", "typescript", "ts", "tsx", "json"], load: async () => javascript({ typescript: true, jsx: true }) }),
  LanguageDescription.of({ name: "C++", alias: ["cpp", "c++", "c", "cc", "h"], load: async () => cpp() }),
];

const languageOf = (id: CodeLanguage) => {
  switch (id) {
    case "sql":
      return sql({ dialect: MySQL });
    case "markdown":
      return markdown({ codeLanguages: FENCES, completeHTMLTags: false });
    case "java":
      return java();
    case "python":
      return python();
    case "javascript":
      return javascript();
    case "cpp":
      return cpp();
  }
};

const v = (name: string, alpha?: number) => `rgb(var(--c-${name})${alpha === undefined ? "" : ` / ${alpha}`})`;

const theme = EditorView.theme({
  "&": { height: "100%", fontSize: "13.5px", backgroundColor: "transparent", color: v("slate-200") },
  "&.cm-focused": { outline: "none" },
  ".cm-scroller": { overflow: "auto", lineHeight: "1.6", fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" },
  ".cm-content": { caretColor: v("indigo-300"), padding: "12px 0" },
  ".cm-line": { padding: "0 14px" },
  ".cm-cursor": { borderLeftColor: v("indigo-300") },
  ".cm-gutters": { backgroundColor: "transparent", color: v("slate-500"), border: "none" },
  ".cm-lineNumbers .cm-gutterElement": { padding: "0 6px 0 14px" },
  ".cm-activeLine": { backgroundColor: v("white", 0.04) },
  ".cm-activeLineGutter": { backgroundColor: "transparent", color: v("slate-300") },
  ".cm-selectionBackground, &.cm-focused .cm-selectionBackground, .cm-content ::selection": { backgroundColor: v("indigo-500", 0.35) },
  ".cm-placeholder": { color: v("slate-600") },
  "&.cm-focused .cm-matchingBracket": { backgroundColor: v("indigo-500", 0.3), outline: "none" },
  "&.cm-focused .cm-nonmatchingBracket": { backgroundColor: v("rose-500", 0.3) },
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
    // Markdown
    { tag: t.heading, color: v("sky-300"), fontWeight: "600" },
    { tag: [t.link, t.url], color: v("indigo-300") },
    { tag: t.monospace, color: v("emerald-300") },
    { tag: t.quote, color: v("slate-400") },
    { tag: [t.processingInstruction, t.contentSeparator], color: v("slate-500") },
    { tag: t.strong, fontWeight: "600" },
    { tag: t.emphasis, fontStyle: "italic" },
  ]),
);

/** Backticks close too: SQL names, inline code and code fences. */
const brackets = EditorState.languageData.of(() => [{ closeBrackets: { brackets: ["(", "[", "{", "'", '"', "`"] } }]);

/** What marks a change that came in through `value`, not from typing. */
const fromOutside = Annotation.define<boolean>();

export function CodeEditor({
  value,
  onChange,
  language,
  readOnly = false,
  placeholder,
  ariaLabel,
  lineNumbers: numbers = language !== "markdown",
  wrap = language === "markdown" || language === "sql",
  autoFocus = false,
  onRun,
  className = "",
}: {
  value: string;
  onChange?: (text: string) => void;
  language: CodeLanguage;
  readOnly?: boolean;
  placeholder?: string;
  ariaLabel: string;
  lineNumbers?: boolean;
  /** Long lines wrap instead of scrolling sideways (on for Markdown and SQL). */
  wrap?: boolean;
  autoFocus?: boolean;
  /** Ctrl+Enter (Cmd+Enter): run what is written. */
  onRun?: () => void;
  className?: string;
}) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const lang = useRef(new Compartment());
  const edit = useRef(new Compartment());
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const onRunRef = useRef(onRun);
  onRunRef.current = onRun;
  const initial = useRef({ value, language, readOnly });

  useEffect(() => {
    if (!host.current) return;
    const first = initial.current;
    const state = EditorState.create({
      doc: first.value,
      extensions: [
        ...(numbers ? [lineNumbers(), highlightActiveLineGutter()] : []),
        highlightActiveLine(),
        drawSelection(),
        history(),
        indentOnInput(),
        bracketMatching(),
        closeBrackets(), // closes brackets and quotes; this is not the suggestion popup, which is not installed
        brackets,
        EditorState.tabSize.of(4),
        ...(wrap ? [EditorView.lineWrapping] : []),
        // the run key goes first: the default Ctrl+Enter inserts a blank line
        Prec.highest(
          keymap.of([
            {
              key: "Mod-Enter",
              run: () => {
                if (!onRunRef.current) return false;
                onRunRef.current();
                return true;
              },
            },
          ]),
        ),
        keymap.of([...closeBracketsKeymap, ...defaultKeymap, ...historyKeymap, indentWithTab]),
        // no spell check, no auto-capitals, no keyboard suggestions or autocorrect on a phone
        EditorView.contentAttributes.of({ spellcheck: "false", autocorrect: "off", autocapitalize: "off", autocomplete: "off", "aria-label": ariaLabel }),
        ...(placeholder ? [placeholderText(placeholder)] : []),
        theme,
        highlight,
        lang.current.of(languageOf(first.language)),
        edit.current.of([EditorState.readOnly.of(first.readOnly), EditorView.editable.of(!first.readOnly)]),
        EditorView.updateListener.of((u) => {
          if (u.docChanged && !u.transactions.some((tr) => tr.annotation(fromOutside))) onChangeRef.current?.(u.state.doc.toString());
        }),
      ],
    });
    const created = new EditorView({ state, parent: host.current });
    view.current = created;
    if (autoFocus) created.focus();
    return () => {
      created.destroy();
      view.current = null;
    };
    // the editor is built once; value, language and readOnly reach it through the effects below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // a value that is not what the editor holds (another task, a note changed on disk): show it, keep the caret in range
  useEffect(() => {
    const ed = view.current;
    if (!ed) return;
    const now = ed.state.doc.toString();
    if (value === now) return;
    const at = Math.min(ed.state.selection.main.head, value.length);
    ed.dispatch({ changes: { from: 0, to: now.length, insert: value }, selection: { anchor: at }, annotations: fromOutside.of(true) });
  }, [value]);

  useEffect(() => {
    view.current?.dispatch({ effects: lang.current.reconfigure(languageOf(language)) });
  }, [language]);

  useEffect(() => {
    view.current?.dispatch({ effects: edit.current.reconfigure([EditorState.readOnly.of(readOnly), EditorView.editable.of(!readOnly)]) });
  }, [readOnly]);

  return <div ref={host} className={`h-full min-h-0 min-w-0 ${className}`} />;
}
