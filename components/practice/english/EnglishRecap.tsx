"use client";

// What is left of a finished conversation: the words Sam taught, a few things you said that could be said in richer words,
// and the conversation itself. Nothing here is a score. The richer-words part is written by Claude after the conversation
// ends, so this page asks again every few seconds until it is there.

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Loader2, MessageCircle, RefreshCw, Trash2 } from "lucide-react";
import { Card, PageHeader, SectionTitle, PAGE, BackLink, Button } from "@/components/ui";
import { PARTNER_NAME, myTurns, type EnglishSession } from "@/lib/english/english";
import { wordCount } from "@/lib/interview/interviewLexicon";
import { useLocalDate, WordItem } from "./shared";

const POLL_MS = 2500;

export function EnglishRecap({ initial }: { initial: EnglishSession }) {
  const router = useRouter();
  const [session, setSession] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const date = useLocalDate(session.endedAt ?? session.createdAt);

  const state = session.recap?.state ?? null;
  useEffect(() => {
    if (state !== "running") return;
    const timer = window.setInterval(async () => {
      const res = await fetch(`/api/practice/english/${session.id}`, { cache: "no-store" }).catch(() => null);
      if (res?.ok) setSession((await res.json()) as EnglishSession);
    }, POLL_MS);
    return () => window.clearInterval(timer);
  }, [state, session.id]);

  async function again() {
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/practice/english/${session.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "recap" }) }).catch(() => null);
    if (res?.ok) setSession((await res.json()) as EnglishSession);
    else setError("The recap could not be started again.");
    setBusy(false);
  }

  async function talkAgain() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/practice/english", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
      const j = (await res.json().catch(() => null)) as { id?: number; error?: string } | null;
      if (!res.ok || !j?.id) throw new Error(j?.error ?? "A new conversation could not be started.");
      router.push(`/practice/english/${j.id}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    const res = await fetch(`/api/practice/english/${session.id}`, { method: "DELETE" }).catch(() => null);
    if (res?.ok) router.push("/practice/english");
    else {
      setError("The conversation could not be deleted.");
      setBusy(false);
    }
  }

  const spoken = myTurns(session).reduce((n, t) => n + wordCount(t.text), 0);
  const minutes = Math.max(1, Math.round(session.elapsedSec / 60));
  const upgrades = session.recap?.upgrades ?? [];

  return (
    <div className={PAGE}>
      <BackLink href="/practice/english">English practice</BackLink>
      <PageHeader
        title={`Conversation ${session.id}`}
        subtitle={[date, `${minutes} ${minutes === 1 ? "minute" : "minutes"}`, session.topic].filter(Boolean).join(" · ")}
        actions={
          <>
            {confirmDelete ? (
              <span className="inline-flex items-center gap-1 rounded-lg border border-rose-400/30 bg-rose-500/10 p-0.5 text-xs">
                <span className="px-2 text-rose-100">Delete it and its words?</span>
                <Button variant="ghost" size="sm" onClick={() => void remove()} disabled={busy}>
                  Delete
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setConfirmDelete(false)}>
                  Keep
                </Button>
              </span>
            ) : (
              <Button onClick={() => setConfirmDelete(true)}>
                <Trash2 size={15} aria-hidden /> Delete
              </Button>
            )}
            <Button variant="primary" onClick={() => void talkAgain()} disabled={busy}>
              {busy ? <Loader2 size={15} className="animate-spin" aria-hidden /> : <MessageCircle size={15} aria-hidden />} Talk again
            </Button>
          </>
        }
      />

      {error && (
        <p role="alert" className="mb-5 rounded-xl border border-rose-400/30 bg-rose-500/10 p-3.5 text-sm text-rose-200">
          {error}
        </p>
      )}

      <div className="space-y-5">
        <dl className="grid grid-cols-3 gap-3">
          {[
            ["Words you said", spoken],
            ["New words from Sam", session.words.length],
            ["Minutes", minutes],
          ].map(([k, v]) => (
            <Card key={k} className="p-4">
              <dt className="text-2xs font-bold uppercase tracking-wider text-slate-500">{k}</dt>
              <dd className="mt-1 text-2xl font-bold tabular-nums text-white">{v}</dd>
            </Card>
          ))}
        </dl>

        <Card className="p-5">
          <SectionTitle>New words</SectionTitle>
          {session.words.length === 0 ? (
            <p className="text-sm text-slate-400">No new words came up this time.</p>
          ) : (
            <ul className="grid gap-2.5 sm:grid-cols-2">
              {session.words.map((w) => (
                <WordItem key={w.word.toLowerCase()} w={w} />
              ))}
            </ul>
          )}
        </Card>

        <Card className="p-5">
          <SectionTitle>Another way to say it</SectionTitle>
          {state === "running" && (
            <p role="status" className="flex items-center gap-2 text-sm text-slate-300">
              <Loader2 size={15} className="animate-spin" aria-hidden /> Looking through what you said for words you could swap… the page updates when it is ready.
            </p>
          )}
          {state === "failed" && (
            <div className="flex flex-wrap items-center gap-3 text-sm text-slate-300">
              <p className="min-w-0 flex-1">This part could not be written{session.recap?.error ? `: ${session.recap.error}` : "."}</p>
              <Button size="sm" onClick={() => void again()} disabled={busy}>
                <RefreshCw size={13} aria-hidden /> Try again
              </Button>
            </div>
          )}
          {state === null && (
            <Button size="sm" onClick={() => void again()} disabled={busy}>
              <RefreshCw size={13} aria-hidden /> Write it now
            </Button>
          )}
          {state === "done" && upgrades.length === 0 && <p className="text-sm text-slate-400">Nothing to suggest this time.</p>}
          {state === "done" && upgrades.length > 0 && (
            <ul className="space-y-3">
              {upgrades.map((u, i) => (
                <li key={`${u.k}-${i}`} className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5">
                  <p className="text-sm text-slate-400">
                    You said: <span className="text-slate-200">“{u.said}”</span>
                  </p>
                  <p className="mt-1.5 flex gap-2 text-sm font-semibold text-white">
                    <ArrowRight size={15} className="mt-0.5 shrink-0 text-indigo-300" aria-hidden /> {u.better}
                  </p>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-300">{u.note}</p>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="p-5">
          <details>
            <summary className="cursor-pointer text-xs font-bold uppercase tracking-wider text-slate-400">The conversation ({session.turns.length} turns)</summary>
            <ol className="mt-4 space-y-3">
              {session.turns.map((t) => (
                <li key={t.k} className="text-sm leading-relaxed">
                  <span className={`mr-2 text-2xs font-bold uppercase tracking-wider ${t.who === "me" ? "text-indigo-300" : "text-emerald-300"}`}>{t.who === "me" ? "You" : PARTNER_NAME}</span>
                  <span className="text-slate-200">{t.text}</span>
                </li>
              ))}
            </ol>
          </details>
        </Card>
      </div>
    </div>
  );
}
