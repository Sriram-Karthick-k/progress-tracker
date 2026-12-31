"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { ArrowUpRight } from "lucide-react";
import { roadmapByKey, roadmapProgressIds } from "@/lib/learn/roadmap";
import { weightedPct } from "@/lib/progress/status";
import { useProgress } from "@/components/progress/ProgressProvider";
import { domainIcon } from "@/components/learn/domainIcons";
import { CountUp } from "@/components/ui/CountUp";
import { PAGE, BackLink } from "@/components/ui";

// React Flow measures the DOM, so render it client-only.
const RoadmapGraph = dynamic(
  () => import("@/components/roadmap/RoadmapGraph").then((m) => m.RoadmapGraph),
  {
    ssr: false,
    loading: () => (
      <div className="grid h-[560px] place-items-center rounded-2xl border border-white/10 bg-slate-950/40 text-sm text-slate-500">
        Loading roadmap…
      </div>
    ),
  }
);

const LEGEND = [
  { c: "bg-emerald-400", label: "Done" },
  { c: "bg-amber-400", label: "In progress" },
  { c: "bg-rose-400/80", label: "Not started" },
];

export function RoadmapView({ roadmapKey }: { roadmapKey: string }) {
  const { get } = useProgress();
  const roadmap = roadmapByKey(roadmapKey);

  if (!roadmap) {
    return <div className="px-8 py-16 text-center text-slate-400">Unknown roadmap.</div>;
  }

  const pct = weightedPct(roadmapProgressIds(roadmap).map((id) => get(id).status));
  const Icon = domainIcon(roadmap.icon);
  const isDsa = roadmap.key === "dsa";
  const secondaryHref = isDsa ? "/problems" : `/resources/${roadmap.key}`;
  const secondaryLabel = isDsa ? "Open the problem list" : "Open topic resources";

  return (
    <div className={`flex h-[calc(100dvh-3.25rem)] flex-col lg:h-[calc(100dvh-var(--nav-top,0px))] ${PAGE}`}>
      <BackLink phoneOnly href="/roadmap">All roadmaps</BackLink>

      <div className="mb-4 flex flex-wrap items-center gap-x-5 gap-y-3">
        <div className="flex items-center gap-3">
          <div className={`grid h-10 w-10 place-items-center rounded-xl bg-gradient-to-br text-onaccent shadow-card ${roadmap.accent}`}>
            <Icon size={20} />
          </div>
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl">{roadmap.name} roadmap</h1>
            <p className="text-xs text-slate-500">Follow it top to bottom · click a topic to open the work · scroll to move, Ctrl + scroll to zoom</p>
          </div>
        </div>

        <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2">
          <span className="text-2xl font-extrabold tabular-nums text-white"><CountUp value={`${pct}%`} /></span>
          <span className="text-xs text-slate-500">complete</span>
        </div>

        <div className="flex items-center gap-3">
          {LEGEND.map((l) => (
            <span key={l.label} className="flex items-center gap-1.5 text-xs text-slate-400">
              <span className={`h-2.5 w-2.5 rounded-full ${l.c}`} /> {l.label}
            </span>
          ))}
        </div>

        <Link
          href={secondaryHref}
          className="ml-auto inline-flex items-center gap-1 text-sm font-medium text-indigo-300 transition hover:text-indigo-200"
        >
          {secondaryLabel} <ArrowUpRight size={14} />
        </Link>
      </div>

      <div className="min-h-0 flex-1">
        <RoadmapGraph roadmap={roadmap} />
      </div>
    </div>
  );
}
