"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Database, Flag, Loader2, Play, RotateCcw, Send, SkipForward, Trophy } from "lucide-react";
import { Card, PAGE } from "@/components/ui";
import { CodeEditor } from "@/components/ui/CodeEditor";
import { isLongBox, type PracticeStatus, type SqlSession, type SqlTask } from "@/lib/practice/practiceParse";
import type { Review } from "@/lib/practice/practiceAnswers";
import { DeadlinePanel } from "./DeadlinePanel";
import type { EngineState, Grid as GridData, RunOutcome, TablePreview } from "@/lib/practice/mysqlEngine";
import { SessionHeader } from "./SessionHeader";
import { ReviewPanel } from "./ReviewPanel";
import { PracticeTimer } from "./PracticeTimer";
import { LEVEL_COLOR, STATUS_STYLE, effectiveStatus, summarize } from "./shared";

type Engine = { state: EngineState; detail: string };
type Outcome = RunOutcome & { status?: PracticeStatus };
type Tab = "yours" | "expected" | "diff";

/* --------------------------------- result grid --------------------------------- */

function Grid({ grid, empty }: { grid: GridData | null; empty: string }) {
  if (!grid || !grid.columns.length) return <div className="px-4 py-6 text-center text-sm text-slate-500">{empty}</div>;
  return (
    <div className="max-h-72 overflow-auto">
      <table className="w-full border-collapse text-left font-mono text-xs">
        <thead className="sticky top-0 bg-slate-900">
          <tr>
            {grid.columns.map((c, i) => (
              <th key={i} className="whitespace-nowrap border-b border-white/10 px-3 py-1.5 font-semibold text-slate-300">{c}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {grid.rows.map((r, i) => (
            <tr key={i} className="border-b border-white/5 last:border-0">
              {r.map((v, j) => (
                <td key={j} className={`whitespace-nowrap px-3 py-1 ${v === "NULL" ? "text-slate-600" : "text-slate-200"}`}>{v}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {grid.truncated && <div className="px-3 py-1.5 text-xs text-slate-500">Showing the first 200 rows.</div>}
    </div>
  );
}

function DiffRows({ title, tone, rows, columns }: { title: string; tone: "rose" | "emerald"; rows: string[][]; columns: string[] }) {
  if (!rows.length) return null;
  const cls = tone === "rose" ? "border-rose-500/40 bg-rose-500/[0.07] text-slate-200" : "border-emerald-500/40 bg-emerald-500/[0.07] text-slate-200";
  return (
    <div className="mb-3">
      <div className="mb-1 text-xs font-semibold text-slate-400">{title}</div>
      <div className={`overflow-auto rounded-lg border ${cls}`}>
        <table className="w-full font-mono text-xs">
          <thead>
            <tr>{columns.map((c, i) => <th key={i} className="whitespace-nowrap px-3 py-1 text-left font-semibold opacity-70">{c}</th>)}</tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>{r.map((v, j) => <td key={j} className="whitespace-nowrap px-3 py-0.5">{v}</td>)}</tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ---------------------------------- the editor ---------------------------------- */

function Editor({ value, onChange, onRun }: { value: string; onChange: (v: string) => void; onRun: () => void }) {
  return (
    <div className="h-72 overflow-hidden rounded-xl border border-white/10 bg-slate-950 focus-within:border-indigo-400/60">
      <CodeEditor value={value} onChange={onChange} onRun={onRun} language="sql" ariaLabel="SQL query" placeholder="Write one SELECT query. Ctrl+Enter runs it." />
    </div>
  );
}

/* --------------------------------- the workspace --------------------------------- */

export function MysqlWorkspace({ session, statements, drafts, reviews, prev, next }: { session: SqlSession; statements: Record<string, string>; drafts: Record<string, string>; reviews: Record<string, Review[]>; prev: number | null; next: number | null }) {
  const router = useRouter();
  const [cur, setCur] = useState(() => (session.items.find((t) => t.status === "Not started" || t.status === "In progress") ?? session.items[0]).q);
  const task: SqlTask = session.items.find((t) => t.q === cur) ?? session.items[0];
  const status = effectiveStatus(task, undefined);
  const sum = summarize(session, () => undefined);
  const pct = sum.totalPoints ? Math.round((sum.points / sum.totalPoints) * 100) : 0;

  const [engine, setEngine] = useState<Engine | null>(null);
  const [tables, setTables] = useState<Record<string, TablePreview[] | string>>({});
  const [sql, setSql] = useState("");
  const [busy, setBusy] = useState<"run" | "submit" | null>(null);
  const [out, setOut] = useState<Outcome | null>(null);
  const [tab, setTab] = useState<Tab>("expected"); // the expected output is there to read before anything is run
  const [error, setError] = useState("");
  const [expectedBy, setExpectedBy] = useState<Record<string, GridData | null>>({}); // the reference output of each task, from the preview
  const [reviewsBy, setReviewsBy] = useState<Record<string, Review[]>>(reviews);

  /* ----- the engine ----- */
  const poll = useCallback(async () => {
    try {
      const r = await fetch("/api/practice/mysql", { cache: "no-store" });
      setEngine(await r.json());
    } catch {
      setEngine({ state: "engine-off", detail: "Could not reach the app." });
    }
  }, []);
  useEffect(() => {
    void poll();
  }, [poll]);
  useEffect(() => {
    if (engine?.state !== "starting") return;
    const id = window.setInterval(poll, 2000);
    return () => window.clearInterval(id);
  }, [engine?.state, poll]);
  async function startEngine() {
    setEngine({ state: "starting", detail: "Starting MySQL…" });
    const r = await fetch("/api/practice/mysql", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "start" }) }).catch(() => null);
    if (r?.ok) setEngine(await r.json());
    else void poll();
  }
  const ready = engine?.state === "ready";

  /* ----- the query of every task is kept in data/practice/answers-<n>.json (lib/practice/practiceAnswers.ts), not in the browser ----- */
  const text = useRef<Record<string, string>>({ ...drafts }); // the newest text of each task, saved or not
  const unsaved = useRef<string | null>(null); // the task whose newest text the file does not have yet
  const timer = useRef<number | null>(null);
  const [imported, setImported] = useState(0);

  const saveNow = useCallback(
    async (keepalive = false) => {
      if (timer.current !== null) window.clearTimeout(timer.current);
      timer.current = null;
      const q = unsaved.current;
      if (!q) return;
      unsaved.current = null;
      try {
        const r = await fetch("/api/practice/answers", { method: "PUT", keepalive, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ session: session.n, q, sql: text.current[q] ?? "" }) });
        if (!r.ok) setError((await r.json().catch(() => ({}))).error || "Could not save your query.");
      } catch {
        setError("Could not save your query: the app did not answer.");
      }
    },
    [session.n]
  );
  useEffect(() => {
    const leave = () => void saveNow(true);
    window.addEventListener("pagehide", leave);
    return () => {
      window.removeEventListener("pagehide", leave);
      void saveNow(true);
    };
  }, [saveNow]);

  // queries an older version of the app kept in this browser move into the file once, and the browser's copy goes only after the file has it
  useEffect(() => {
    const keys: Record<string, string> = {}; // task -> its browser key
    const old: Record<string, string> = {}; // task -> the text in it
    try {
      const prefix = `practice.sql.${session.n}.`;
      for (const k of Object.keys(localStorage)) {
        if (!k.startsWith(prefix)) continue;
        const q = k.slice(prefix.length).toUpperCase();
        keys[q] = k;
        const v = localStorage.getItem(k) ?? "";
        if (v.trim()) old[q] = v;
      }
    } catch {
      return; // no browser storage: nothing to carry over
    }
    if (!Object.keys(keys).length) return;
    let alive = true;
    (async () => {
      let kept: Record<string, string> = {};
      if (Object.keys(old).length) {
        try {
          const r = await fetch("/api/practice/answers", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ session: session.n, legacy: old }) });
          if (!r.ok) return; // the file did not take them: they stay in the browser and are tried again next time
          kept = (await r.json()).drafts ?? {};
        } catch {
          return;
        }
      }
      try {
        // a browser copy goes when it was blank, or when the file now holds a query for that task
        for (const [q, k] of Object.entries(keys)) if (!old[q] || kept[q]) localStorage.removeItem(k);
      } catch {
        /* it just stays there */
      }
      if (!alive) return;
      for (const [q, v] of Object.entries(kept)) if (!text.current[q]?.trim()) text.current[q] = v;
      setImported((i) => i + 1);
    })();
    return () => {
      alive = false;
    };
  }, [session.n]);

  useEffect(() => {
    setSql(text.current[cur] ?? "");
    setOut(null);
    setError("");
    setTab("expected");
    return () => void saveNow(); // leaving a task saves it
  }, [cur, saveNow]);
  // after the old browser copies arrive, fill an editor that is still empty
  useEffect(() => {
    if (imported) setSql((s) => (s.trim() ? s : text.current[cur] ?? ""));
  }, [imported, cur]);
  const edit = (v: string) => {
    setSql(v);
    text.current[cur] = v;
    unsaved.current = cur;
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void saveNow(), 600);
  };

  /* ----- the tables of the current task ----- */
  useEffect(() => {
    if (!ready || tables[cur]) return;
    let alive = true;
    fetch("/api/practice/mysql", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "preview", session: session.n, q: cur }) })
      .then((r) => r.json())
      .then((d) => {
        if (!alive) return;
        setTables((t) => ({ ...t, [cur]: d.tables ?? d.error ?? "Could not load the tables." }));
        if (d.expected) setExpectedBy((e) => ({ ...e, [cur]: d.expected }));
      })
      .catch(() => alive && setTables((t) => ({ ...t, [cur]: "Could not load the tables." })));
    return () => {
      alive = false;
    };
  }, [ready, cur, session.n, tables]);

  /* ----- run and submit ----- */
  async function go(action: "run" | "submit") {
    if (busy || !sql.trim()) return;
    setBusy(action);
    setError("");
    try {
      await saveNow(); // the text on the page is in the file before it is run
      const r = await fetch("/api/practice/mysql", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, session: session.n, q: cur, sql }) });
      const d = await r.json();
      if (!r.ok) setError(d.error || "Could not run that.");
      else {
        setOut(d);
        setTab(d.verdict ? (d.verdict.ok ? "yours" : "diff") : "yours");
        if (d.engine && d.engine !== "ready") void poll();
        if (d.status) router.refresh();
      }
    } catch {
      setError("Could not reach the app.");
    } finally {
      setBusy(null);
    }
  }

  async function mark(s?: PracticeStatus, start?: boolean) {
    setError("");
    const r = await fetch("/api/practice", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ session: session.n, q: cur, status: s, start }) }).catch(() => null);
    if (!r?.ok) setError((await r?.json().catch(() => ({})))?.error || "Could not save.");
    else router.refresh();
  }

  const act = "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition disabled:opacity-50";
  const preview = tables[cur];
  const verdict = out?.verdict ?? null;
  const expected = out?.expected ?? expectedBy[cur] ?? null; // after a run its own copy, before that the one the preview brought
  const expectedEmpty = !ready ? "Start MySQL to see the expected output." : preview === undefined ? "Loading the expected output…" : "The expected output has no rows.";
  const tabBtn = (t: Tab, label: string) => (
    <button key={t} onClick={() => setTab(t)} className={`rounded-md px-3 py-1 text-xs font-semibold transition ${tab === t ? "bg-white/[0.1] text-white" : "text-slate-500 hover:text-white"}`}>
      {label}
    </button>
  );

  return (
    <div className={PAGE}>
      <SessionHeader session={session} kindLabel="MySQL" accent="text-amber-400" prev={prev} next={next}>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-xs font-medium text-slate-300">
          <span className={`h-2 w-2 rounded-full ${ready ? "bg-emerald-400" : engine?.state === "starting" ? "animate-pulse bg-sky-400" : "bg-amber-400"}`} />
          {ready ? "MySQL 8.4 running" : engine?.state === "starting" ? "MySQL starting…" : engine ? "MySQL not running" : "checking MySQL…"}
        </span>
      </SessionHeader>

      {engine && !ready && (
        <Card className="mb-5 flex flex-wrap items-center gap-4 border-amber-500/30 bg-amber-500/[0.05] p-4">
          <Database size={20} className="shrink-0 text-amber-300" />
          <div className="min-w-0 flex-1 text-sm text-slate-300">
            <div className="font-semibold text-white">{engine.state === "starting" ? "Starting MySQL…" : "MySQL is not running"}</div>
            <div className="text-slate-400">{engine.detail}</div>
          </div>
          {(engine.state === "absent" || engine.state === "stopped") && (
            <button onClick={startEngine} className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-500 px-3.5 py-2 text-sm font-semibold text-onaccent transition hover:bg-indigo-400">
              <Play size={14} /> Start MySQL
            </button>
          )}
          {(engine.state === "engine-off" || engine.state === "no-docker") && (
            <button onClick={poll} className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3.5 py-2 text-sm font-semibold text-slate-200 transition hover:border-white/25">
              <RotateCcw size={14} /> Check again
            </button>
          )}
          {engine.state === "starting" && <Loader2 size={18} className="animate-spin text-sky-300" />}
        </Card>
      )}
      {error && <div className="mb-4 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-sm text-rose-200">{error}</div>}

      <div className="grid gap-5 xl:grid-cols-[15rem_minmax(0,1fr)_minmax(0,1.15fr)]">
        {/* ---- tasks, timer, score ---- */}
        <aside className="space-y-4 xl:sticky xl:top-[calc(1.5rem+var(--nav-top,0px))] xl:self-start">
          <Card className="p-2">
            {session.items.map((t) => {
              const st = effectiveStatus(t, undefined);
              return (
                <button
                  key={t.q}
                  onClick={() => setCur(t.q)}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition ${cur === t.q ? "bg-white/[0.07] text-white" : "text-slate-400 hover:bg-white/[0.04] hover:text-white"}`}
                >
                  <span className="w-6 text-xs font-bold" style={{ color: LEVEL_COLOR[t.level] }}>{t.q}</span>
                  <span className="min-w-0 flex-1 truncate">{t.title}</span>
                  <span title={st} className={`h-2 w-2 shrink-0 rounded-full ${STATUS_STYLE[st].dot}`} />
                </button>
              );
            })}
          </Card>
          {isLongBox(session.timeBoxMinutes) ? (
            <DeadlinePanel day={session.day} minutes={session.timeBoxMinutes} solved={sum.solved} total={sum.total} finished={sum.finished} completed={!!session.completedOn} />
          ) : (
            <PracticeTimer n={session.n} minutes={session.timeBoxMinutes} />
          )}
          <Card className="p-4">
            <div className="flex items-center gap-2 text-2xs font-bold uppercase tracking-wider text-slate-500">
              <Trophy size={14} /> Score
            </div>
            <div className="mt-1.5 flex items-baseline gap-2">
              <span className="text-3xl font-bold tabular-nums text-white">{sum.points}</span>
              <span className="text-sm text-slate-500">/ {sum.totalPoints} points</span>
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
              <div className="h-full rounded-full bg-gradient-to-r from-indigo-400 to-emerald-400 transition-[width]" style={{ width: `${pct}%` }} />
            </div>
            <div className="mt-2 text-xs text-slate-400">{sum.solved} of {sum.total} solved</div>
          </Card>
        </aside>

        {/* ---- the task ---- */}
        <section className="min-w-0 space-y-4">
          <Card className="p-5">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-bold" style={{ color: LEVEL_COLOR[task.level] }}>{task.level}</span>
              <span className="rounded-md border border-white/10 bg-white/[0.04] px-2 py-0.5 font-semibold tabular-nums text-slate-300">{task.points} pts</span>
              <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-semibold ${STATUS_STYLE[status].pill}`}>
                <span className={`h-1.5 w-1.5 rounded-full ${STATUS_STYLE[status].dot}`} /> {status}
              </span>
              {task.orderMatters && <span className="rounded-md border border-white/10 px-2 py-0.5 text-slate-400">row order matters</span>}
            </div>
            <h2 className="mt-2 text-lg font-semibold text-white">{task.q}. {task.title}</h2>
            <div className="md-body mt-3" dangerouslySetInnerHTML={{ __html: statements[task.q] ?? "" }} />
            <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-white/10 pt-4">
              {status === "Not started" && (
                <button onClick={() => mark(undefined, true)} className={`${act} border-transparent bg-indigo-500 text-onaccent hover:bg-indigo-400`}>
                  <Flag size={13} /> Start
                </button>
              )}
              {status !== "Skipped" && status !== "Solved" && (
                <button onClick={() => mark("Skipped")} className={`${act} border-white/10 text-slate-400 hover:border-white/25 hover:text-white`}>
                  <SkipForward size={13} /> Skip
                </button>
              )}
              {status !== "Not started" && (
                <button onClick={() => mark("Not started")} className={`${act} border-white/10 text-slate-500 hover:border-white/25 hover:text-white`} title="Back to Not started">
                  <RotateCcw size={13} /> Reset
                </button>
              )}
            </div>
          </Card>

          <Card className="p-5">
            <div className="text-2xs font-bold uppercase tracking-wider text-slate-500">Tables</div>
            {!ready ? (
              <div className="mt-2 text-sm text-slate-500">Start MySQL to see the tables and their rows.</div>
            ) : preview === undefined ? (
              <div className="mt-2 inline-flex items-center gap-2 text-sm text-slate-500">
                <Loader2 size={14} className="animate-spin" /> Loading the tables…
              </div>
            ) : typeof preview === "string" ? (
              <div className="mt-2 text-sm text-rose-300">{preview}</div>
            ) : (
              <div className="mt-3 space-y-4">
                {preview.map((t) => (
                  <div key={t.name}>
                    <div className="mb-1 flex items-baseline gap-2">
                      <span className="font-mono text-sm font-semibold text-white">{t.name}</span>
                      <span className="text-xs text-slate-500">{t.total} rows</span>
                    </div>
                    <div className="overflow-auto rounded-lg border border-white/10">
                      <table className="w-full border-collapse text-left font-mono text-2xs">
                        <thead className="bg-white/[0.03]">
                          <tr>
                            {t.columns.map((c) => (
                              <th key={c.name} className="whitespace-nowrap px-3 py-1.5 font-semibold text-slate-300">
                                {c.name} <span className="font-normal text-slate-600">{c.type}</span>
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {t.rows.map((r, i) => (
                            <tr key={i} className="border-t border-white/5">
                              {r.map((v, j) => (
                                <td key={j} className={`whitespace-nowrap px-3 py-1 ${v === "NULL" ? "text-slate-600" : "text-slate-300"}`}>{v}</td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </section>

        {/* ---- editor and result ---- */}
        <section className="min-w-0 space-y-4">
          <Card className="p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="text-2xs font-bold uppercase tracking-wider text-slate-500">Query · {task.q}</div>
              <div className="flex items-center gap-2">
                <button
                  disabled={!ready || !!busy || !sql.trim()}
                  onClick={() => go("run")}
                  className={`${act} border-white/10 text-slate-200 hover:border-white/25`}
                  title="Run (Ctrl+Enter): check it without changing the task's status"
                >
                  {busy === "run" ? <Loader2 size={13} className="animate-spin" /> : <Play size={13} />} Run
                </button>
                <button
                  disabled={!ready || !!busy || !sql.trim()}
                  onClick={() => go("submit")}
                  className={`${act} border-transparent bg-emerald-500 text-onaccent hover:bg-emerald-400`}
                  title="Submit: a correct answer marks the task Solved"
                >
                  {busy === "submit" ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />} Submit
                </button>
              </div>
            </div>
            <Editor value={sql} onChange={edit} onRun={() => go("run")} />
          </Card>

          <Card className="overflow-hidden">
            {verdict && (
              <div className={`flex items-center gap-2 border-b px-4 py-2.5 text-sm font-semibold ${verdict.ok ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300" : "border-rose-500/30 bg-rose-500/10 text-rose-300"}`}>
                {verdict.ok ? <Check size={15} /> : <RotateCcw size={15} />}
                <span>{verdict.ok ? "Correct" : "Not yet"}</span>
                <span className="font-normal text-slate-300">· {verdict.message}</span>
                {out?.status === "Solved" && <span className="ml-auto text-xs text-emerald-300">Solved +{task.points}</span>}
              </div>
            )}
            {out?.error && <div className="border-b border-rose-500/30 bg-rose-500/10 px-4 py-2.5 font-mono text-xs text-rose-200">{out.error}</div>}
            {verdict?.namesDiffer && verdict.ok && <div className="border-b border-white/10 px-4 py-1.5 text-xs text-amber-300">The column names differ from the expected ones. The values match, so it passes.</div>}
            <div className="flex items-center gap-1 border-b border-white/10 px-2 py-1.5">
              {tabBtn("yours", "Your output")}
              {tabBtn("expected", expected ? `Expected · ${expected.rows.length}${expected.truncated ? "+" : ""} row${expected.rows.length === 1 ? "" : "s"}` : "Expected")}
              {tabBtn("diff", "Difference")}
              {out && <span className="ml-auto pr-2 text-xs text-slate-500">{out.ms} ms</span>}
            </div>
            {tab === "yours" && <Grid grid={out?.result ?? null} empty={out?.error ? "The query did not run." : busy ? "Running…" : out ? "The query returned no rows." : "Run your query to see its output here."} />}
            {tab === "expected" && <Grid grid={expected} empty={expectedEmpty} />}
            {tab === "diff" && (
              <div className="p-4">
                {verdict && !verdict.missing.length && !verdict.extra.length ? (
                  <div className="text-sm text-slate-400">{verdict.ok ? "No difference." : verdict.message}</div>
                ) : verdict ? (
                  <>
                    <DiffRows title="Rows you are missing" tone="rose" rows={verdict.missing} columns={out?.expected?.columns ?? []} />
                    <DiffRows title="Rows that should not be there" tone="emerald" rows={verdict.extra} columns={out?.result?.columns ?? []} />
                  </>
                ) : (
                  <div className="text-sm text-slate-500">Run a query to compare it.</div>
                )}
              </div>
            )}
          </Card>

          <ReviewPanel
            key={cur}
            session={session.n}
            q={cur}
            reviews={reviewsBy[cur] ?? []}
            onReviews={(q, rs) => setReviewsBy((m) => ({ ...m, [q]: rs }))}
            flush={() => saveNow()}
            empty={!sql.trim()}
            emptyHint="Write a query first: there is nothing to check yet."
            placeholder="Optional question, e.g. “Is a LEFT JOIN the right choice here?” or “Why is one row missing?”"
          />
        </section>
      </div>
    </div>
  );
}
