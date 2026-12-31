"use client";

import { useEffect, useState } from "react";
import type { WordMark } from "@/lib/english/englishWords";

/** A date in the reader's own format. It is filled in after the page loads, so the server and the browser never disagree on it. */
export function useLocalDate(iso: string | null): string {
  const [text, setText] = useState("");
  useEffect(() => setText(iso ? new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : ""), [iso]);
  return text;
}

export function LocalDate({ iso }: { iso: string | null }) {
  return <>{useLocalDate(iso)}</>;
}

/** "3:05" for 185 seconds. */
export const clockText = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, "0")}`;

export type ShownWord = WordMark & { fresh?: boolean };

/** One taught word: the word, what it means, and an example. `fresh` marks one that has just arrived. */
export function WordItem({ w }: { w: ShownWord }) {
  return (
    <li className={`rounded-xl border px-3.5 py-3 ${w.fresh ? "border-indigo-400/40 bg-indigo-500/10" : "border-white/10 bg-white/[0.03]"}`}>
      <p className="text-base font-bold leading-snug text-white">{w.word}</p>
      <p className="mt-0.5 text-sm leading-snug text-slate-300">{w.meaning}</p>
      {w.example && <p className="mt-1 text-sm italic leading-snug text-slate-400">“{w.example}”</p>}
    </li>
  );
}
