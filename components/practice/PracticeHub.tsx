"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Boxes, CalendarDays, Code2, Database, MessagesSquare, Network } from "lucide-react";
import { EmptyState } from "@/components/ui/EmptyState";
import { Card, LoadMore, PAGE, PageHeader, useInfinite } from "@/components/ui";
import { Ring } from "@/components/progress/Ring";
import { useProgress } from "@/components/progress/ProgressProvider";
import { formatTimeBox, isLongBox, type Session } from "@/lib/practice/practiceParse";
import { deadlineLabel } from "./DeadlinePanel";
import { SessionActions } from "./SessionActions";
import { NewSessionButton, TRACK_LABEL, type Track } from "./NewSession";
import { LEVEL_COLOR, STATUS_STYLE, appId, effectiveStatus, isFinished, numberOf, summarize, useRecordLeetCodeSolves, type Summary } from "./shared";

const STATE_STYLE = {
  Ready: "border-white/10 bg-white/[0.04] text-slate-300",
  "In progress": "border-sky-500/40 bg-sky-500/10 text-sky-300",
  Finished: "border-emerald-500/40 bg-emerald-500/10 text-emerald-300",
  Completed: "border-emerald-500/40 bg-emerald-500/10 text-emerald-300",
} as const;

// each kind has its own colour, used for its icon tile and its bar in the chart
const KIND: Record<Track, { icon: typeof Code2; tile: string; bar: string; text: string }> = {
  dsa: { icon: Code2, tile: "bg-indigo-500/15 text-indigo-300", bar: "from-indigo-500 to-violet-400", text: "text-indigo-300" },
  mysql: { icon: Database, tile: "bg-amber-500/15 text-amber-300", bar: "from-amber-500 to-orange-400", text: "text-amber-300" },
  lld: { icon: Boxes, tile: "bg-emerald-500/15 text-emerald-300", bar: "from-emerald-500 to-teal-400", text: "text-emerald-300" },
  hld: { icon: Network, tile: "bg-sky-500/15 text-sky-300", bar: "from-sky-500 to-cyan-400", text: "text-sky-300" },
};
const TRACKS = ["dsa", "mysql", "lld", "hld"] as const;

const DUE_TONE = { ok: "text-slate-400", soon: "text-amber-300", over: "text-rose-400" } as const;

/** "5 days left" for an unfinished weekly-style session; nothing for short or finished ones. */
function dueText(s: Session, sum: Summary) {
  if (!isLongBox(s.timeBoxMinutes) || sum.state === "Finished" || sum.state === "Completed") return null;
  const d = deadlineLabel(s.day, s.timeBoxMinutes);
  return d ? <span className={`font-semibold ${DUE_TONE[d.tone]}`}>{d.text}</span> : null;
}

/** One tile per item: its level on the bottom edge, its status in the fill. */
function Tiles({ s, status, size = "md" }: { s: Session; status: (i: number) => ReturnType<typeof effectiveStatus>; size?: "sm" | "md" }) {
  return (
    <div className="flex flex-wrap gap-1">
      {s.items.map((p, i) => {
        const st = status(i);
        return (
          <span
            key={p.q}
            title={`${p.q} · ${p.title} · ${p.level} · ${STATUS_STYLE[st].label}`}
            className={`grid place-items-center rounded-md border font-bold ${size === "sm" ? "h-6 min-w-[1.6rem] px-1 text-2xs" : "h-8 min-w-[2.2rem] px-1.5 text-2xs"} ${STATUS_STYLE[st].fill}`}
            style={{ boxShadow: `inset 0 -2px 0 ${LEVEL_COLOR[p.level] ?? "#475569"}` }}
          >
            {p.q}
          </span>
        );
      })}
    </div>
  );
}

/** For a long session (20 problems): one thin segment per item instead of a tile, so a row stays one line. */
function Strip({ s, status }: { s: Session; status: (i: number) => ReturnType<typeof effectiveStatus> }) {
  return (
    <div className="flex gap-0.5">
      {s.items.map((p, i) => (
        <span key={p.q} title={`${p.q} · ${p.title} · ${STATUS_STYLE[status(i)].label}`} className={`h-5 w-1.5 rounded-sm ${STATUS_STYLE[status(i)].dot}`} />
      ))}
    </div>
  );
}

export function PracticeHub({ sessions, next }: { sessions: Session[]; next: number }) {
  const { get } = useProgress();
  const [filter, setFilter] = useState<"all" | Track>("all");
  useRecordLeetCodeSolves(sessions);

  const appStatus = (id: string) => get(id).status;
  const itemStatus = (s: Session) => (i: number) => {
    const p = s.items[i];
    return effectiveStatus(p, numberOf(p) ? appStatus(appId(p)) : undefined);
  };
  const rows = sessions.map((s) => ({ s, sum: summarize(s, appStatus) }));
  const total = (f: (x: Summary) => number) => rows.reduce((n, x) => n + f(x.sum), 0);
  const items = total((x) => x.total);
  const solved = total((x) => x.solved);
  const points = total((x) => x.points);
  const totalPoints = total((x) => x.totalPoints);
  const finished = rows.filter((x) => x.sum.state === "Finished" || x.sum.state === "Completed").length;
  const overall = totalPoints ? Math.round((points / totalPoints) * 100) : 0;

  // what to pick up: the newest session you have started but not finished, else the newest one not started
  const newest = [...rows].reverse();
  const target = newest.find((x) => x.sum.state === "In progress") ?? newest.find((x) => x.sum.state === "Ready") ?? null;
  const upNext = target ? target.s.items.findIndex((_, i) => !isFinished(itemStatus(target.s)(i))) : -1;

  const shown = rows.filter((x) => filter === "all" || x.s.kind === filter);
  // newest first, a few at a time: the rest arrive as you scroll
  const newestFirst = [...shown].reverse();
  const feed = useInfinite(newestFirst.length, 8, filter);
  const count = (k: Track) => sessions.filter((s) => s.kind === k).length;
  const chip = (value: "all" | Track, label: string, n: number) => (
    <button
      key={value}
      onClick={() => setFilter(value)}
      className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
        filter === value ? "border-indigo-400/60 bg-indigo-500/15 text-indigo-300" : "border-white/10 text-slate-400 hover:border-white/25 hover:text-white"
      }`}
    >
      {label} <span className="tabular-nums text-slate-500">{n}</span>
    </button>
  );

  const resume = target?.sum.state === "In progress";
  return (
    <div className={PAGE}>
      <PageHeader title="Practice" subtitle="Timed sessions, easy to hard. DSA on LeetCode; MySQL, LLD and HLD right here, with Claude to check your approach." actions={<NewSessionButton next={next} />} />

      {/* ---- English: an open conversation, not a session of tasks ---- */}
      <Link href="/practice/english" className="lift group mb-6 flex items-center gap-3.5 rounded-2xl border border-white/10 bg-white/[0.03] p-4 hover:border-indigo-400/40 hover:bg-white/[0.05]">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-fuchsia-500/15 text-fuchsia-300">
          <MessagesSquare size={19} aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-bold text-white">English</span>
          <span className="block text-xs text-slate-400">Talk out loud with a partner who teaches you new words as you go. As often as you like; nothing is scored.</span>
        </span>
        <ArrowRight size={16} className="shrink-0 text-slate-500 transition group-hover:text-white" aria-hidden />
      </Link>

      {/* ---- continue + overall ---- */}
      <div className="stagger mb-8 grid gap-4 lg:grid-cols-3">
        {target ? (
          <Link href={`/practice/${target.s.n}${target.s.kind === "dsa" && upNext >= 0 ? `#${target.s.items[upNext].q.toLowerCase()}` : ""}`} className="group min-w-0 lg:col-span-2">
            <Card lift className="relative h-full overflow-hidden p-5 group-hover:border-indigo-400/40 sm:p-6">
              <div className={`pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-gradient-to-br opacity-20 blur-3xl ${KIND[target.s.kind].bar}`} />
              <div className="relative flex items-center gap-4 sm:gap-5">
                <Ring pct={target.sum.totalPoints ? (target.sum.points / target.sum.totalPoints) * 100 : 0} size={80}>
                  <div>
                    <div className="text-lg font-bold tabular-nums text-white">{target.sum.points}</div>
                    <div className="-mt-0.5 text-2xs text-slate-500">of {target.sum.totalPoints}</div>
                  </div>
                </Ring>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-2xs font-bold uppercase tracking-wider">
                    <span className="text-slate-500">{resume ? "Continue" : "Up next"}</span>
                    <span className={KIND[target.s.kind].text}>Practice {target.s.n} · {TRACK_LABEL[target.s.kind]}</span>
                    {dueText(target.s, target.sum)}
                  </div>
                  <div className="mt-1 truncate text-lg font-semibold text-white sm:text-xl">{target.s.title}</div>
                  {upNext >= 0 && (
                    <div className="mt-0.5 truncate text-sm text-slate-400">
                      <span className="font-semibold text-slate-300">{target.s.items[upNext].q}</span> ·{" "}
                      {numberOf(target.s.items[upNext]) ? `${numberOf(target.s.items[upNext])}. ` : ""}
                      {target.s.items[upNext].title} · <span style={{ color: LEVEL_COLOR[target.s.items[upNext].level] }}>{target.s.items[upNext].level}</span>
                    </div>
                  )}
                </div>
              </div>
              <div className="relative mt-5 flex flex-wrap items-center justify-between gap-3">
                <Tiles s={target.s} status={itemStatus(target.s)} />
                <span className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-indigo-500 px-5 text-sm font-semibold text-onaccent transition group-hover:gap-2.5 group-hover:bg-indigo-400 sm:w-auto">
                  {resume ? "Resume" : "Start"} <ArrowRight size={15} />
                </span>
              </div>
            </Card>
          </Link>
        ) : (
          <EmptyState art="practice" title={sessions.length ? "Nothing left to continue" : "No sessions yet"} className="lg:col-span-2">
            {sessions.length ? "Start a new session from the top right." : "Start one from the top right."}
          </EmptyState>
        )}

        <Card className="min-w-0 p-5 sm:p-6">
          <div className="flex items-center gap-5">
            <Ring pct={overall} size={80}>
              <div className="text-lg font-bold tabular-nums text-white">
                {overall}
                <span className="text-xs text-slate-500">%</span>
              </div>
            </Ring>
            <dl className="grid flex-1 gap-1.5 text-sm">
              {[
                ["Points", `${points} / ${totalPoints}`],
                ["Solved", `${solved} / ${items}`],
                ["Sessions done", `${finished} / ${sessions.length}`],
              ].map(([k, v]) => (
                <div key={k} className="flex items-baseline justify-between gap-3">
                  <dt className="text-slate-500">{k}</dt>
                  <dd className="font-semibold tabular-nums text-white">{v}</dd>
                </div>
              ))}
            </dl>
          </div>
          {sessions.length > 0 && (
            <div className="mt-5 hidden sm:block">
              <div className="text-2xs font-bold uppercase tracking-wider text-slate-600">Score by session</div>
              <div className="mt-1.5 flex h-10 items-end gap-1" aria-label="Score by session">
                {rows.slice(-14).map(({ s, sum }) => {
                  const pct = sum.totalPoints ? (sum.points / sum.totalPoints) * 100 : 0;
                  return (
                    <div key={s.n} title={`Practice ${s.n} · ${TRACK_LABEL[s.kind]} · ${sum.points} of ${sum.totalPoints} points`} className="flex h-full flex-1 items-end rounded-sm bg-white/[0.05]">
                      <div className={`w-full rounded-sm bg-gradient-to-t ${KIND[s.kind].bar}`} style={{ height: `${Math.max(pct, 5)}%` }} />
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </Card>
      </div>

      {/* ---- all sessions ---- */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h2 className="text-base font-semibold tracking-tight text-white">Sessions</h2>
        <div className="flex items-center gap-2">
          {chip("all", "All", sessions.length)}
          {TRACKS.filter((k) => count(k) > 0).map((k) => chip(k, TRACK_LABEL[k], count(k)))}
        </div>
      </div>

      {shown.length === 0 ? (
        <EmptyState art="practice" title={sessions.length ? "No sessions of this kind yet" : "No sessions yet"}>
          {sessions.length ? "Pick another kind above, or start one from the top right." : "Start one from the top right."}
        </EmptyState>
      ) : (
        <Card className="stagger divide-y divide-white/5 overflow-hidden">
          {newestFirst.slice(0, feed.shown).map(({ s, sum }) => {
            const k = KIND[s.kind];
            const Icon = k.icon;
            const pct = sum.totalPoints ? Math.round((sum.points / sum.totalPoints) * 100) : 0;
            const pill = `shrink-0 rounded-full border px-2.5 py-0.5 text-center text-2xs font-semibold normal-case tracking-normal ${STATE_STYLE[sum.state]}`;
            return (
              <div key={s.n} className="group flex items-center transition hover:bg-white/[0.03]">
                <Link href={`/practice/${s.n}`} className="flex min-w-0 flex-1 items-center gap-3.5 py-3.5 pl-4 pr-1 sm:gap-4 sm:pl-5">
                  <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl sm:h-11 sm:w-11 ${k.tile}`}>
                    <Icon size={19} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 text-2xs font-bold uppercase tracking-wider">
                      <span className="text-slate-500">Practice {s.n}</span>
                      <span className={k.text}>{TRACK_LABEL[s.kind]}</span>
                      <span className={`ml-auto sm:hidden ${pill}`}>{sum.state}</span>
                    </div>
                    <div className="truncate font-semibold text-white group-hover:text-indigo-500">{s.title}</div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-3 text-xs text-slate-500">
                      {s.day && (
                        <span className="inline-flex items-center gap-1">
                          <CalendarDays size={11} /> {s.day}
                        </span>
                      )}
                      <span>{s.items.length} {s.kind === "dsa" ? "problems" : "tasks"}</span>
                      {s.timeBoxMinutes ? <span>{formatTimeBox(s.timeBoxMinutes)}</span> : <span>untimed</span>}
                      {dueText(s, sum)}
                    </div>
                    <div className="mt-2 flex items-center gap-2.5 sm:hidden">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
                        <div className={`h-full rounded-full bg-gradient-to-r ${k.bar}`} style={{ width: `${pct}%` }} />
                      </div>
                      <span className="text-xs font-semibold tabular-nums text-white">
                        {sum.points}
                        <span className="font-normal text-slate-500"> / {sum.totalPoints}</span>
                      </span>
                    </div>
                  </div>
                  <div className="hidden max-w-[16rem] shrink-0 lg:block">
                    {s.items.length > 10 ? <Strip s={s} status={itemStatus(s)} /> : <Tiles s={s} status={itemStatus(s)} size="sm" />}
                  </div>
                  <div className="hidden w-32 shrink-0 sm:block">
                    <div className="mb-1 flex items-baseline justify-between text-xs">
                      <span className="font-semibold tabular-nums text-white">{sum.points}<span className="font-normal text-slate-500"> / {sum.totalPoints}</span></span>
                      <span className="text-slate-500">{pct}%</span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
                      <div className={`h-full rounded-full bg-gradient-to-r ${k.bar}`} style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                  <span className={`hidden w-24 sm:block ${pill}`}>{sum.state}</span>
                </Link>
                <div className="shrink-0 pr-2 sm:pr-3">
                  <SessionActions n={s.n} title={s.title} completed={!!s.completedOn} variant="row" />
                </div>
              </div>
            );
          })}
          <LoadMore more={feed.more} shown={feed.shown} total={newestFirst.length} sentinel={feed.sentinel} onMore={feed.showMore} />
        </Card>
      )}
    </div>
  );
}
