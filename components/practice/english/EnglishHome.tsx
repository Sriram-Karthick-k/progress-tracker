"use client";

// The front page of the English practice: start talking (with a subject if you like), carry on a conversation that was not
// finished, every word you have been taught, and your earlier conversations. Opening the page starts the speech engine, and
// Start waits for it. Talking is PC only (the microphone and the engine are there); the words and the conversations read
// fine on a phone.

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, BookOpenText, Loader2, MessagesSquare, Play } from "lucide-react";
import { EmptyState } from "@/components/EmptyState";
import { Card, PageHeader, SectionTitle } from "@/components/ui";
import { EngineLine } from "@/components/interview/EngineLine";
import { useMediaQuery } from "@/components/interview/hooks/useMediaQuery";
import { useVoiceEngine } from "@/components/interview/hooks/useVoiceEngine";
import { TOPIC_MAX, type EnglishSummary, type KnownWord } from "@/lib/english";
import { LocalDate, WordItem } from "./shared";

const WORDS_SHOWN = 12;

export function EnglishHome({ sessions, words }: { sessions: EnglishSummary[]; words: KnownWord[] }) {
  const router = useRouter();
  const wide = useMediaQuery("(min-width: 768px)");
  const voice = useVoiceEngine({ poll: wide === true });
  const engineReady = wide === false || voice.ready; // a phone does not run the engine
  const [topic, setTopic] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [allWords, setAllWords] = useState(false);

  // a conversation that was opened and never used says nothing, so it is not listed
  const used = sessions.filter((s) => s.opener || s.spoken > 0);
  const open = used.find((s) => !s.endedAt);
  const done = used.filter((s) => s !== open);
  const shown = allWords ? words : words.slice(0, WORDS_SHOWN);

  async function start() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/practice/english", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ topic: topic.trim() || undefined }) });
      const j = (await res.json().catch(() => null)) as { id?: number; error?: string } | null;
      if (!res.ok || !j?.id) throw new Error(j?.error ?? "A conversation could not be started.");
      router.push(`/practice/english/${j.id}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-6 sm:px-6 lg:px-10 lg:py-8">
      <Link href="/practice" className="mb-3 inline-flex min-h-[36px] items-center gap-1.5 text-sm font-medium text-slate-400 hover:text-white">
        <ArrowLeft size={15} aria-hidden /> Practice
      </Link>
      <PageHeader title="English" subtitle="Talk out loud with Sam, who gives you the words as you go and says what they mean. It is not a test: nothing is scored, and nobody is judging how you speak." />

      <div className="space-y-6">
        <Card className="p-5 sm:p-6">
          <div className="flex items-start gap-3.5">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-indigo-500/15 text-indigo-300">
              <MessagesSquare size={20} aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="text-base font-bold text-white">Start talking</h2>
              <p className="mt-0.5 text-sm text-slate-400">Sam says more than you do, and each reply brings a few new words. Stuck for a word? Say what you mean another way, and Sam gives you the word.</p>
            </div>
          </div>

          <label htmlFor="english-topic" className="mt-4 block text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Talk about <span className="font-normal normal-case tracking-normal text-slate-500">(optional)</span>
          </label>
          <input
            id="english-topic"
            value={topic}
            maxLength={TOPIC_MAX}
            disabled={busy}
            onChange={(e) => setTopic(e.target.value)}
            placeholder="Anything. Or a trip, your work, a film you liked…"
            autoComplete="off"
            className="mt-1 h-10 w-full rounded-lg border border-white/10 bg-white/[0.04] px-3 text-sm text-slate-100 outline-none transition placeholder:text-slate-500 focus:border-indigo-400/60 disabled:opacity-60"
          />

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            {wide !== false ? <EngineLine engine={voice.info} onRestart={() => void voice.restart()} /> : <span className="text-xs text-slate-500">Talking runs on the PC.</span>}
            <button
              type="button"
              onClick={() => void start()}
              disabled={busy || wide === false || !engineReady}
              className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 px-6 text-sm font-semibold text-onaccent transition hover:brightness-110 disabled:opacity-50 sm:w-auto"
            >
              {busy ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <Play size={16} aria-hidden />}
              {busy ? "Starting…" : "Start talking"}
            </button>
          </div>
          {error && (
            <p role="alert" className="mt-3 rounded-lg border border-rose-400/30 bg-rose-500/10 p-3 text-xs text-rose-200">
              {error}
            </p>
          )}
        </Card>

        {open && (
          <Link href={`/practice/english/${open.id}`} className="group flex items-center gap-3 rounded-2xl border border-indigo-400/30 bg-indigo-500/10 p-4 transition hover:border-indigo-300/50">
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold uppercase tracking-wider text-indigo-200">Carry on where you stopped</p>
              <p className="mt-1 truncate text-sm font-semibold text-white">
                Conversation {open.id}
                {open.topic ? ` · ${open.topic}` : ""}
              </p>
              <p className="truncate text-xs text-slate-300">
                {open.minutes} min · {open.words} new {open.words === 1 ? "word" : "words"}
              </p>
            </div>
            <ArrowRight size={16} className="shrink-0 text-slate-300 transition group-hover:text-white" aria-hidden />
          </Link>
        )}

        <section aria-label="Words">
          <div className="mb-3 flex items-baseline justify-between gap-3">
            <SectionTitle>
              <span className="inline-flex items-center gap-2">
                <BookOpenText size={14} aria-hidden /> Words you have been taught
              </span>
            </SectionTitle>
            <span className="text-xs tabular-nums text-slate-500">{words.length}</span>
          </div>
          {words.length === 0 ? (
            <Card className="px-6 py-10 text-center text-sm text-slate-400">Your words will be listed here, newest first, with what they mean.</Card>
          ) : (
            <>
              <ul className="grid gap-2.5 sm:grid-cols-2">
                {shown.map((w) => (
                  <WordItem key={w.word.toLowerCase()} w={w} />
                ))}
              </ul>
              {words.length > WORDS_SHOWN && (
                <button type="button" onClick={() => setAllWords((v) => !v)} className="mt-3 text-xs font-semibold text-indigo-300 hover:text-indigo-200">
                  {allWords ? "Show fewer" : `Show all ${words.length}`}
                </button>
              )}
            </>
          )}
        </section>

        <section aria-label="Conversations">
          <SectionTitle>Conversations</SectionTitle>
          {done.length === 0 ? (
            <EmptyState icon={MessagesSquare} title="No conversations yet">
              The first one is a few minutes of talking, nothing more.
            </EmptyState>
          ) : (
            <Card className="divide-y divide-white/5 overflow-hidden">
              {done.map((s) => (
                <Link key={s.id} href={`/practice/english/${s.id}`} className="flex items-center gap-3 px-4 py-3.5 transition hover:bg-white/[0.03] sm:px-5">
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-x-2 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      <span>Conversation {s.id}</span>
                      <LocalDate iso={s.endedAt ?? s.createdAt} />
                    </p>
                    <p className="mt-0.5 truncate text-sm font-semibold text-white">{s.topic ?? s.opener ?? "No words spoken"}</p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {s.minutes} min · you said {s.spoken} words · {s.words} new {s.words === 1 ? "word" : "words"}
                    </p>
                  </div>
                  <ArrowRight size={15} className="shrink-0 text-slate-500" aria-hidden />
                </Link>
              ))}
            </Card>
          )}
        </section>
      </div>
    </div>
  );
}
