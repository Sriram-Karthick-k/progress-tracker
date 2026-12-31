"use client";

// The progress card: four numbers on top (how many finished, the latest score, the best, the average) and, under them,
// how the last few interviews went one measure at a time: score, pace, filler words and confident moments. One chart with a
// switch (not four charts) keeps it readable on a phone. Colour is never the only signal: the change is written out
// ("+6 since the one before"), and a single interview is a single dot with a sentence saying so.

import { useState } from "react";
import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, CartesianGrid } from "recharts";
import { CountUp } from "@/components/ui/CountUp";
import { SegmentPill, Segments } from "@/components/ui/Segments";
import { useMotionLevel } from "@/components/appearance/useMotionLevel";
import { TREND_KEYS, trendChange, trendSeries, type ProgressStats, type TrendKey, type TrendPoint } from "@/lib/interview/interviewTrends";

const v = (name: string, alpha?: number) => `rgb(var(--c-${name})${alpha === undefined ? "" : ` / ${alpha}`})`;

const MEASURE: Record<TrendKey, { tab: string; title: string; unit: string; better: "up" | "down" | null; domain: [number | "auto", number | "auto"]; hint: string }> = {
  score: { tab: "Score", title: "Overall score", unit: "", better: "up", domain: [0, 100], hint: "Out of 100." },
  pace: { tab: "Pace", title: "Speaking pace", unit: " wpm", better: null, domain: ["auto", "auto"], hint: "Words a minute. Around 120 to 160 is easy to follow." },
  filler: { tab: "Fillers", title: "Filler words", unit: "", better: "down", domain: [0, "auto"], hint: "Per 100 words. Lower is better." },
  confident: { tab: "Confident", title: "Confident moments", unit: "%", better: "up", domain: [0, 100], hint: "The share of moments that came across as confident." },
};

const day = (iso: string) => new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" }).format(new Date(iso));

function Stat({ label, value, note, tone = "text-slate-400" }: { label: string; value: string; note?: string; tone?: string }) {
  return (
    <div className="min-w-0 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5">
      <p className="truncate text-2xs font-semibold uppercase tracking-wider text-slate-500">{label}</p>
      <p className="mt-1 text-2xl font-extrabold leading-none tabular-nums text-white"><CountUp value={value} /></p>
      <p className={`mt-1 truncate text-2xs ${tone}`}>{note ?? " "}</p>
    </div>
  );
}

export function TrendsCard({ points, stats }: { points: TrendPoint[]; stats: ProgressStats }) {
  const [key, setKey] = useState<TrendKey>("score");
  const motion = useMotionLevel(); // the line draws itself in, unless Appearance > Motion is Off
  const m = MEASURE[key];
  const series = trendSeries(points, key);
  const change = trendChange(series);
  // up is good for a score, down is good for filler words, and pace has no good direction
  const tone = !change || change.delta === 0 || m.better === null ? "text-slate-400" : (change.delta > 0) === (m.better === "up") ? "text-emerald-400" : "text-amber-400";
  const data = series.map((p) => ({ ...p, label: day(p.at) }));
  const d = stats.latest?.delta ?? null;

  return (
    <section aria-label="Progress" className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
      <h2 className="text-base font-semibold tracking-tight text-white">Progress</h2>
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-2 xl:grid-cols-4">
        <Stat label="Finished" value={String(stats.finished)} note={stats.finished === 1 ? "interview" : "interviews"} />
        <Stat label="Latest" value={stats.latest ? String(stats.latest.score) : "—"} note={d === null ? (stats.latest ? "first one" : undefined) : d === 0 ? "same as before" : `${d > 0 ? "+" : "−"}${Math.abs(d)} since before`} tone={d === null || d === 0 ? "text-slate-400" : d > 0 ? "text-emerald-400" : "text-amber-400"} />
        <Stat label="Best" value={stats.best ? String(stats.best.score) : "—"} note={stats.best ? `interview #${stats.best.n}` : undefined} />
        <Stat label="Average" value={stats.average !== null ? String(stats.average) : "—"} note={points.length > 1 ? `last ${points.length}` : undefined} />
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <div role="radiogroup" aria-label="Measure" className="inline-flex max-w-full overflow-x-auto rounded-lg border border-white/10 bg-white/[0.03] p-0.5">
          <Segments>
            {TREND_KEYS.map((k) => (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={key === k}
                onClick={() => setKey(k)}
                className={`relative whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${key === k ? "text-white" : "text-slate-400 hover:text-slate-200"}`}
              >
                {key === k && <SegmentPill className="rounded-md bg-indigo-500/25" />}
                <span className="relative">{MEASURE[k].tab}</span>
              </button>
            ))}
          </Segments>
        </div>
        {change && (
          <span className={`text-xs font-semibold ${tone}`}>
            {m.title}: {change.latest}
            {m.unit} ({change.delta === 0 ? "same" : `${change.delta > 0 ? "+" : "−"}${Math.abs(change.delta)}${m.unit.trim() === "%" ? " points" : ""}`})
          </span>
        )}
      </div>

      {series.length === 0 ? (
        <p className="mt-3 rounded-lg border border-dashed border-white/15 p-4 text-center text-sm text-slate-400">{key === "pace" || key === "filler" ? "Nothing was said out loud in these interviews, so there is no pace to show." : "Nothing to show yet."}</p>
      ) : (
        <div className="mt-3 h-44 w-full" role="img" aria-label={`${m.title} for ${series.length} interviews: ${series.map((p) => `${p.value}${m.unit}`).join(", ")}`}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: -18 }}>
              <CartesianGrid stroke={v("white", 0.08)} vertical={false} />
              <XAxis dataKey="label" tick={{ fill: v("slate-400"), fontSize: 11 }} tickLine={false} axisLine={false} interval="preserveStartEnd" />
              <YAxis domain={m.domain} tick={{ fill: v("slate-400"), fontSize: 11 }} tickLine={false} axisLine={false} width={44} allowDecimals={false} />
              <Tooltip
                cursor={{ stroke: v("white", 0.2) }}
                contentStyle={{ background: v("slate-800"), border: `1px solid ${v("white", 0.15)}`, borderRadius: 10, fontSize: 12, color: v("white") }}
                labelStyle={{ color: v("slate-400") }}
                itemStyle={{ color: v("white") }}
                formatter={(value: number) => [`${value}${m.unit}`, m.title]}
                labelFormatter={(label, items) => `${label} · interview #${(items?.[0]?.payload as { n?: number } | undefined)?.n ?? ""}`}
              />
              <Line type="monotone" dataKey="value" stroke={v("indigo-400")} strokeWidth={2.5} dot={{ r: 4, fill: v("indigo-400"), strokeWidth: 0 }} activeDot={{ r: 6 }} isAnimationActive={motion !== "off"} animationDuration={900} animationEasing="ease-out" />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
      <p className="mt-2 text-2xs text-slate-500">
        {m.hint}
        {points.length === 1 ? " The line appears after your second interview." : ""}
      </p>
    </section>
  );
}
