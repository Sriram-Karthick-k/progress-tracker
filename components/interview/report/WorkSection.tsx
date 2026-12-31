"use client";

// What I made in a round, kept with the interview: the question, the code, the design notes with their diagram, and the
// whiteboard as it was left (read only, the same Excalidraw as in the room). Read back out of the saved round by
// lib/interview/interviewWork.ts, so it is the same thing the Notebook files hold.

import { useState } from "react";
import dynamic from "next/dynamic";
import { Check, Copy, Download, Loader2 } from "lucide-react";
import { Card, SectionTitle } from "@/components/ui";
import { roundWork, type RoundWork } from "@/lib/interview/interviewWork";
import type { PublicRound } from "@/lib/interview/interviewTypes";
import { useDiagram } from "../workspaces/useDiagram";

const Board = dynamic(() => import("../workspaces/WhiteboardCanvas"), {
  ssr: false,
  loading: () => (
    <div className="grid h-full place-items-center text-sm text-slate-400">
      <span className="inline-flex items-center gap-2">
        <Loader2 size={16} className="animate-spin" aria-hidden /> Opening the whiteboard…
      </span>
    </div>
  ),
});

const BLOCK = "rounded-xl border border-white/10 bg-white/[0.03]";
const MONO = "font-mono text-xs leading-relaxed text-slate-200";

/** A small labelled row above a block of work, with at most one action at its right. */
function Head({ label, children }: { label: string; children?: React.ReactNode }) {
  return (
    <div className="mb-2 flex min-h-[36px] items-center justify-between gap-3">
      <h4 className="text-2xs font-bold uppercase tracking-wider text-slate-400">{label}</h4>
      {children}
    </div>
  );
}

const ACTION = "inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-3 text-xs font-semibold text-slate-200 transition hover:bg-white/[0.08]";

function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className={ACTION}
      onClick={() =>
        void navigator.clipboard?.writeText(text).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        })
      }
    >
      {copied ? <Check size={14} className="text-emerald-400" aria-hidden /> : <Copy size={14} aria-hidden />}
      {copied ? "Copied" : label}
    </button>
  );
}

function Notes({ text, label }: { text: string; label: string }) {
  return (
    <div className="min-w-0">
      <Head label={label}>
        <CopyButton text={text} />
      </Head>
      <pre tabIndex={0} aria-label={label} className={`${BLOCK} ${MONO} max-h-[28rem] overflow-auto whitespace-pre-wrap break-words p-4`}>
        {text.trim()}
      </pre>
    </div>
  );
}

function Diagram({ code }: { code: string }) {
  const { drawn, error } = useDiagram(code);
  return (
    <div className="min-w-0">
      <Head label="Class diagram" />
      <div className={`${BLOCK} max-h-[28rem] overflow-auto p-4`} aria-label="Class diagram">
        {drawn && "svg" in drawn ? (
          <div className={`[&_svg]:mx-auto [&_svg]:h-auto [&_svg]:max-w-full ${error ? "opacity-50" : ""}`} dangerouslySetInnerHTML={{ __html: drawn.svg }} />
        ) : (
          <p className="py-6 text-center text-sm text-slate-400">{error ? "" : "Drawing…"}</p>
        )}
        {error && (
          <p role="status" className="mt-3 text-xs text-amber-300">
            The diagram has a mistake and cannot be drawn. {error} It is still in the notes.
          </p>
        )}
      </div>
    </div>
  );
}

/** The board as an .excalidraw file, which excalidraw.com and the Notebook's drawings open. */
function downloadBoard(n: number, w: RoundWork) {
  const elements = (JSON.parse(w.scene ?? "{\"elements\":[]}") as { elements: unknown[] }).elements;
  const file = JSON.stringify({ type: "excalidraw", version: 2, source: "interview-preparation", elements, appState: { viewBackgroundColor: "#ffffff" }, files: {} });
  const url = URL.createObjectURL(new Blob([file], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `interview-${n}-round-${w.i + 1}-board.excalidraw`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function Whiteboard({ n, w }: { n: number; w: RoundWork }) {
  return (
    <div className="min-w-0">
      <Head label={`Whiteboard, ${w.shapes} ${w.shapes === 1 ? "shape" : "shapes"}`}>
        <button type="button" className={ACTION} onClick={() => downloadBoard(n, w)}>
          <Download size={14} aria-hidden /> Download
        </button>
      </Head>
      <div className={`${BLOCK} h-[24rem] overflow-hidden sm:h-[32rem]`} aria-label="Whiteboard, as you left it">
        <Board scene={w.scene ?? ""} readOnly onScene={() => undefined} />
      </div>
    </div>
  );
}

/** The question of the round, as it was asked: the title, and for a design round the scenario the interviewer was given. */
function Question({ w }: { w: RoundWork }) {
  if (!w.title && !w.scenario) return null;
  return (
    <div className={`${BLOCK} mb-4 p-4`}>
      <div className="text-2xs font-bold uppercase tracking-wider text-slate-400">The question</div>
      {w.title && <p className="mt-1.5 text-sm font-semibold text-white">{w.title}</p>}
      {w.scenario && <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-slate-300">{w.scenario}</p>}
    </div>
  );
}

/** Null for the closing talk, which has no workspace. `n` is the interview's number, for the name of a downloaded board. */
export function WorkSection({ n, round }: { n: number; round: PublicRound }) {
  const w = roundWork(round);
  if (w.kind === "none") return null;

  return (
    <Card className="p-5">
      <SectionTitle>Your work</SectionTitle>
      <Question w={w} />
      {w.empty ? (
        <p className="text-sm text-slate-400">{w.kind === "code" ? "Nothing was written in the editor." : w.kind === "text" ? "Nothing was written in the sketch." : "Nothing was drawn or written."}</p>
      ) : w.kind === "code" ? (
        <div className="min-w-0">
          <Head label={`Code${w.language ? `, ${w.language}` : ""}`}>
            <CopyButton text={w.code} />
          </Head>
          <pre tabIndex={0} aria-label="Your code" className={`${BLOCK} ${MONO} max-h-[32rem] overflow-auto p-4`}>
            {w.code.replace(/\s+$/, "")}
          </pre>
        </div>
      ) : w.kind === "text" ? (
        <div className={`grid gap-5 ${w.diagram ? "xl:grid-cols-2" : ""}`}>
          <Notes text={w.notes} label="Notes and class sketch" />
          {w.diagram && <Diagram code={w.diagram} />}
        </div>
      ) : (
        <div className="space-y-5">
          {w.scene ? <Whiteboard n={n} w={w} /> : <p className="text-sm text-slate-400">Nothing was drawn.</p>}
          {w.notes.trim() && <Notes text={w.notes} label="Notes" />}
        </div>
      )}
    </Card>
  );
}
