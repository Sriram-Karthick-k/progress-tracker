"use client";

import { BookOpenText } from "lucide-react";
import { WordItem, type ShownWord } from "./shared";

/** The words the partner has taught in this conversation, newest first, beside the conversation itself. */
export function WordsPanel({ words }: { words: ShownWord[] }) {
  return (
    <section aria-label="New words" className="flex min-h-0 flex-1 flex-col rounded-2xl border border-white/10 bg-white/[0.03] p-5">
      <header className="flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-sm font-bold text-white">
          <BookOpenText size={16} className="text-indigo-300" aria-hidden /> New words
        </h2>
        <span className="rounded-full bg-white/[0.06] px-2.5 py-0.5 text-xs font-semibold tabular-nums text-slate-300" aria-live="polite">
          {words.length}
        </span>
      </header>
      {words.length === 0 ? (
        <p className="mt-6 text-sm leading-relaxed text-slate-400">The words Sam teaches show up here, with what they mean, as Sam says them. You do not have to write anything down.</p>
      ) : (
        <ul className="mt-4 min-h-0 flex-1 space-y-2.5 overflow-y-auto pr-1">
          {words.map((w) => (
            <WordItem key={w.word.toLowerCase()} w={w} />
          ))}
        </ul>
      )}
    </section>
  );
}
