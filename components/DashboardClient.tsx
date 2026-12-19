"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import {
  Flag, ChevronRight, Download, Upload, CalendarCheck, ArrowRight, History, CheckCircle2, Star, RefreshCw,
  Target, ListChecks, Library,
} from "lucide-react";
import { PROBLEMS } from "@/lib/seed-data";
import { RESOURCE_DOMAINS, allTopics, topicProgressId } from "@/lib/learn";
import { weightedPct, statusCounts, STATUS_META, STATUSES, DIFF_COLOR } from "@/lib/status";
import { Card, SectionTitle, PageHeader } from "@/components/ui";
import { ProgressBar } from "@/components/ProgressBar";
import { CountUp } from "@/components/CountUp";
import { StatusDonut } from "@/components/Charts";
import { Heatmap } from "@/components/Heatmap";
import { kindClass } from "@/components/ItemRow";
import { useProgress } from "@/components/ProgressProvider";
import { useFlagged } from "@/components/useFlagged";
import { exportJson } from "@/lib/progress";
import type { ActivityEvent } from "@/lib/progress";
import { patternMastery } from "@/lib/study";
import { getFeed, FeedEntry } from "@/lib/activityFeed";
import type { NoteListing } from "@/lib/notes";

const REVISIT_SHOWN = 5; // the dashboard shows a few; the Bookmarks page has the full list

function recentIcon(changes: ActivityEvent["changes"]) {
  if (changes.status) return changes.status.to === "DONE" ? CheckCircle2 : RefreshCw;
  if (changes.confidence) return Star;
  return Flag;
}

type Stat = { label: string; value: string | number; sub: string; href: string; Icon: LucideIcon; tint: string; bar: string; pct?: number };

const iconBtn =
  "inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] px-3 text-xs font-medium text-slate-300 transition hover:border-white/20 hover:text-white";

export function DashboardClient({ notes }: { notes: NoteListing[] }) {
  const { get, map, replaceAll } = useProgress();
  const fileRef = useRef<HTMLInputElement>(null);
  const flagged = useFlagged(notes);

  const [recent, setRecent] = useState<FeedEntry[]>([]);
  useEffect(() => {
    const refresh = () => setRecent(getFeed().slice(0, 5));
    refresh();
    window.addEventListener("prep-activity", refresh);
    return () => window.removeEventListener("prep-activity", refresh);
  }, [map]);

  const problemStatuses = PROBLEMS.map((p) => get(p.id).status);
  const topicStatuses = RESOURCE_DOMAINS.flatMap((d) =>
    allTopics(d).map((t) => get(topicProgressId(d.key, t.id)).status)
  );
  const allStatuses = [...problemStatuses, ...topicStatuses];
  const total = allStatuses.length;

  const overall = weightedPct(allStatuses);
  const counts = statusCounts(allStatuses);
  const solved = PROBLEMS.filter((p) => get(p.id).status === "DONE").length;
  const topicsDone = topicStatuses.filter((s) => s === "DONE").length;

  // "Progress by area": Problems + each topic domain
  const areas: { name: string; href: string; statuses: string[] }[] = [
    { name: "DSA Problems", href: "/problems", statuses: problemStatuses },
    ...RESOURCE_DOMAINS.map((d) => ({
      name: d.name,
      href: `/resources/${d.key}`,
      statuses: allTopics(d).map((t) => get(topicProgressId(d.key, t.id)).status),
    })),
  ];

  const diffData = ["Easy", "Medium", "Hard"].map((d) => {
    const list = PROBLEMS.filter((p) => p.difficulty === d);
    const done = list.filter((p) => get(p.id).status === "DONE").length;
    return { name: d, done, total: list.length, pct: list.length ? Math.round((100 * done) / list.length) : 0, color: DIFF_COLOR[d] };
  });

  // Needs revisit: the items that have waited longest come first; the rest live on the Bookmarks page.
  const waiting = [...flagged].sort((a, b) => a.touched - b.touched);
  const revisitShown = waiting.slice(0, REVISIT_SHOWN);
  const revisitMore = waiting.length - revisitShown.length;
  const kindCount = (k: string) => flagged.filter((i) => i.kind === k).length;
  const revisitParts = [
    [kindCount("LC"), "problem"],
    [kindCount("TOPIC"), "topic"],
    [kindCount("NOTE"), "note"],
  ]
    .filter(([n]) => (n as number) > 0)
    .map(([n, w]) => `${n} ${w}${n === 1 ? "" : "s"}`)
    .join(" · ");

  const donutData = STATUSES.map((s) => ({ name: STATUS_META[s].label, value: counts[s], color: STATUS_META[s].color }));

  const stats: Stat[] = [
    {
      label: "Overall", value: `${overall}%`, sub: `${counts.DONE} of ${total} items done`, href: "/problems",
      Icon: Target, tint: "bg-indigo-500/15 text-indigo-300", bar: "bg-indigo-500", pct: overall,
    },
    {
      label: "Problems", value: `${solved}/${PROBLEMS.length}`, sub: `${weightedPct(problemStatuses)}% weighted`, href: "/problems",
      Icon: ListChecks, tint: "bg-emerald-500/15 text-emerald-300", bar: "bg-emerald-500", pct: PROBLEMS.length ? Math.round((100 * solved) / PROBLEMS.length) : 0,
    },
    {
      label: "Topics covered", value: `${topicsDone}/${topicStatuses.length}`, sub: `across ${RESOURCE_DOMAINS.length} tracks`, href: "/resources",
      Icon: Library, tint: "bg-sky-500/15 text-sky-300", bar: "bg-sky-500", pct: topicStatuses.length ? Math.round((100 * topicsDone) / topicStatuses.length) : 0,
    },
    {
      label: "Needs revisit", value: flagged.length, sub: revisitParts || "nothing flagged", href: "/notes",
      Icon: Flag, tint: "bg-orange-500/15 text-orange-400", bar: "bg-orange-500",
    },
  ];

  const mastery = patternMastery(get).slice(0, 14);

  function doExport() {
    const blob = new Blob([exportJson(map)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `interview-prep-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
  }
  function onImport(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    const rd = new FileReader();
    rd.onload = () => {
      try {
        replaceAll(JSON.parse(String(rd.result)));
      } catch {
        alert("Invalid backup file.");
      }
    };
    rd.readAsText(f);
    e.target.value = "";
  }

  return (
    <div className="px-4 py-6 sm:px-6 lg:px-10 lg:py-8">
      <PageHeader
        title="Dashboard"
        subtitle="Your progress across problems, topics, and interview prep."
        actions={
          <>
            <button onClick={doExport} className={iconBtn}>
              <Download size={14} /> Export
            </button>
            <button onClick={() => fileRef.current?.click()} className={iconBtn}>
              <Upload size={14} /> Import
            </button>
            <input ref={fileRef} type="file" accept="application/json" onChange={onImport} className="hidden" />
          </>
        }
      />

      <Link
        href="/plan"
        className="group mb-5 flex items-center gap-3 rounded-2xl border border-indigo-500/25 bg-gradient-to-r from-indigo-500/[0.14] via-violet-500/[0.08] to-transparent px-5 py-4 transition hover:border-indigo-500/45"
      >
        <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-indigo-500/20 text-indigo-300">
          <CalendarCheck size={20} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-sm font-bold text-white">Weekly Plan</div>
          <div className="truncate text-xs text-slate-400">Claude plans your week from what you have studied. Tasks tick themselves as you work.</div>
        </div>
        <ArrowRight size={16} className="shrink-0 text-indigo-300 transition group-hover:translate-x-0.5" />
      </Link>

      <div className="stagger mb-5 grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {stats.map((s) => (
          <Link key={s.label} href={s.href} className="group min-w-0">
            <Card lift className="h-full p-4 group-hover:border-white/25 sm:p-5">
              <div className="flex items-center justify-between gap-2">
                <div className="truncate text-[11px] font-bold uppercase tracking-wider text-slate-400 sm:text-xs">{s.label}</div>
                <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-lg ${s.tint}`}>
                  <s.Icon size={15} />
                </span>
              </div>
              <div className="mt-2 text-2xl font-extrabold tabular-nums text-white sm:text-3xl"><CountUp value={s.value} /></div>
              {s.pct !== undefined && (
                <div className="mt-2.5 h-1 overflow-hidden rounded-full bg-white/10">
                  <div className={`bar-grow h-full rounded-full ${s.bar} transition-all`} style={{ width: `${s.pct}%` }} />
                </div>
              )}
              <div className="mt-2 truncate text-xs text-slate-500">{s.sub}</div>
            </Card>
          </Link>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-3 [&>*]:min-w-0">
        <Card className="p-5 lg:col-span-2">
          <SectionTitle>Progress by area</SectionTitle>
          <div className="space-y-1">
            {areas.map((a) => (
              <Link key={a.name} href={a.href} className="group flex items-center gap-4 rounded-lg px-2 py-2.5 transition hover:bg-white/[0.03]">
                <div className="w-28 shrink-0 text-sm font-semibold text-slate-200 group-hover:text-white sm:w-40">{a.name}</div>
                <ProgressBar counts={statusCounts(a.statuses)} total={a.statuses.length} />
                <div className="w-12 shrink-0 text-right text-sm tabular-nums text-slate-400">{weightedPct(a.statuses)}%</div>
                <ChevronRight size={16} className="shrink-0 text-slate-600 transition group-hover:translate-x-0.5 group-hover:text-slate-300" />
              </Link>
            ))}
          </div>
        </Card>

        <div className="flex flex-col gap-4 [&>*]:min-w-0">
          <Card className="p-5">
            <SectionTitle>Status breakdown</SectionTitle>
            <div className="flex items-center gap-5">
              <StatusDonut data={donutData} centerLabel={`${overall}%`} centerSub="Complete" />
              <div className="flex flex-col gap-2.5">
                {STATUSES.map((s) => (
                  <div key={s} className="flex items-center gap-2 text-sm">
                    <span className="h-3 w-3 rounded" style={{ background: STATUS_META[s].color }} />
                    <span className="text-slate-300">{STATUS_META[s].label}</span>
                    <span className="ml-2 tabular-nums text-slate-500">{counts[s]}</span>
                  </div>
                ))}
              </div>
            </div>
          </Card>

          <Card className="flex-1 p-5">
            <SectionTitle>Problems by difficulty</SectionTitle>
            <div className="space-y-4">
              {diffData.map((d) => (
                <div key={d.name}>
                  <div className="mb-1.5 flex items-baseline justify-between gap-2 text-sm">
                    <span className="flex items-center gap-2 font-medium text-slate-200">
                      <span className="h-2 w-2 rounded-full" style={{ background: d.color }} />
                      {d.name}
                    </span>
                    <span className="tabular-nums text-slate-400">
                      <span className="font-semibold text-slate-200">{d.done}</span>/{d.total}
                      <span className="ml-2 inline-block w-9 text-right text-xs text-slate-500">{d.pct}%</span>
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-white/10">
                    <div className="h-full rounded-full transition-all" style={{ width: `${d.pct}%`, background: d.color }} />
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>

        <Card className="p-5 lg:col-span-2">
          <SectionTitle>
            Pattern mastery <span className="font-normal text-slate-600">· weakest first, drill these on LeetCode</span>
          </SectionTitle>
          <div className="grid grid-cols-1 gap-x-8 gap-y-1 sm:grid-cols-2">
            {mastery.map((m) => (
              <Link key={m.pattern} href={`/problems?pattern=${encodeURIComponent(m.pattern)}`} className="group flex items-center gap-3 rounded-lg px-2 py-2 transition hover:bg-white/[0.03]">
                <div className="w-32 shrink-0 truncate text-sm text-slate-300 group-hover:text-white sm:w-36">{m.pattern}</div>
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-950/70 ring-1 ring-inset ring-white/5">
                  <div className="h-full rounded-full bg-indigo-500 transition-all" style={{ width: `${m.pct}%` }} />
                </div>
                <div className="w-12 shrink-0 text-right text-xs tabular-nums text-slate-500">{m.done}/{m.total}</div>
              </Link>
            ))}
          </div>
        </Card>

        <Card className="flex flex-col p-5">
          <div className="mb-1 flex items-center justify-between">
            <SectionTitle>Needs revisit</SectionTitle>
            {flagged.length > 0 && (
              <Link href="/notes" className="text-xs font-medium text-indigo-300 transition hover:text-indigo-200">
                View all
              </Link>
            )}
          </div>
          {flagged.length === 0 ? (
            <p className="text-sm text-slate-500">
              Nothing flagged yet. Hit the <Flag size={13} className="inline -translate-y-0.5 text-orange-400" /> flag on any problem, topic or note to circle back later.
            </p>
          ) : (
            <>
              <p className="mb-2 text-xs text-slate-500">{revisitParts}. Waiting the longest first.</p>
              <div className="mb-3 space-y-0.5">
                {revisitShown.map((x) => (
                  <Link key={x.id} href={x.href} className="group flex items-center gap-2.5 rounded-lg px-2 py-2 transition hover:bg-white/[0.04]">
                    <span className={`shrink-0 rounded-md border px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${kindClass(x.kind)}`}>{x.kind}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm text-slate-200 group-hover:text-white">{x.title}</span>
                      {x.sub && <span className="block truncate text-[11px] text-slate-500">{x.sub}</span>}
                    </span>
                  </Link>
                ))}
              </div>
              {revisitMore > 0 && (
                <Link
                  href="/notes"
                  className="mt-auto inline-flex items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-xs font-medium text-slate-300 transition hover:border-white/20 hover:text-white"
                >
                  {revisitMore} more in Bookmarks <ArrowRight size={13} />
                </Link>
              )}
            </>
          )}
        </Card>
        <div className="flex flex-col lg:col-span-2 [&>*]:flex-1">
          <Heatmap />
        </div>

        <Card className="p-5">
          <div className="mb-4 flex items-center justify-between">
            <SectionTitle>Recent activity</SectionTitle>
            <Link href="/activity" className="text-xs font-medium text-indigo-300 transition hover:text-indigo-200">
              View all
            </Link>
          </div>
          {recent.length === 0 ? (
            <p className="flex items-center gap-2 text-sm text-slate-500">
              <History size={14} className="shrink-0" /> Nothing logged yet.
            </p>
          ) : (
            <div className="space-y-3">
              {recent.map((e) => {
                const Icon = recentIcon(e.event.changes);
                return (
                  <Link key={e.event.id} href={e.item.href} className="group flex items-start gap-2.5">
                    <Icon size={14} className="mt-0.5 shrink-0 text-slate-500 group-hover:text-indigo-300" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-medium text-slate-200 group-hover:text-white">{e.item.label}</div>
                      <div className="truncate text-[11px] text-slate-500">{e.summary}</div>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </Card>

      </div>
    </div>
  );
}
