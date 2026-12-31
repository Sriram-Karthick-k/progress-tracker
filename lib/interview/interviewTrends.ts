// The history part of the Interview hub (pure): which interviews are still open and which are history, and the numbers that
// make the trend chart (score, pace, filler words, confident moments) over the last few finished interviews.
// Everything is read from LoopSummary rows (lib/interview/interview.ts `summarize`), so a phone can draw it from GET /api/interview.

import type { LoopSummary } from "./interviewTypes";

export const TREND_MAX = 8;
const OPEN = ["draft", "ready", "live", "paused"];

/** The time an interview belongs to in a list: when it ended, or when it was made if it has not ended. */
const when = (l: Pick<LoopSummary, "finishedAt" | "createdAt">) => Date.parse(l.finishedAt ?? l.createdAt) || 0;

export function groupLoops(loops: LoopSummary[]): { open: LoopSummary[]; history: LoopSummary[] } {
  const newest = (a: LoopSummary, b: LoopSummary) => when(b) - when(a) || b.n - a.n;
  return {
    open: loops.filter((l) => OPEN.includes(l.status)).sort(newest),
    history: loops.filter((l) => !OPEN.includes(l.status)).sort(newest),
  };
}

export type TrendPoint = { n: number; at: string; score: number; wpm: number | null; filler: number | null; confident: number | null };
export const TREND_KEYS = ["score", "pace", "filler", "confident"] as const;
export type TrendKey = (typeof TREND_KEYS)[number];

/** The finished interviews that have a report, oldest first, the last `max` of them. */
export function trendPoints(loops: LoopSummary[], max = TREND_MAX): TrendPoint[] {
  return loops
    .filter((l) => l.status === "done" && l.overall !== null)
    .sort((a, b) => when(a) - when(b) || a.n - b.n)
    .slice(-max)
    .map((l) => ({
      n: l.n,
      at: l.finishedAt ?? l.createdAt,
      score: l.overall as number,
      // a pace of zero means nothing was said (or only typed), which is no pace at all
      wpm: l.metrics.wpmMedian && l.metrics.wpmMedian > 0 ? l.metrics.wpmMedian : null,
      filler: l.metrics.wpmMedian && l.metrics.wpmMedian > 0 ? l.metrics.fillerPer100 : null,
      confident: l.metrics.confidentShare,
    }));
}

/** One line of the chart: the points that have this number. The confident share is a percentage. */
export function trendSeries(points: TrendPoint[], key: TrendKey): { n: number; at: string; value: number }[] {
  const pick = (p: TrendPoint): number | null => (key === "score" ? p.score : key === "pace" ? p.wpm : key === "filler" ? p.filler : p.confident === null ? null : Math.round(p.confident * 100));
  return points.flatMap((p) => {
    const value = pick(p);
    return value === null ? [] : [{ n: p.n, at: p.at, value }];
  });
}

/** The latest value and how far it moved from the one before; null when there is no earlier point to compare with. */
export function trendChange(series: { value: number }[]): { latest: number; delta: number } | null {
  if (series.length < 2) return null;
  const latest = series[series.length - 1].value;
  return { latest, delta: Math.round((latest - series[series.length - 2].value) * 10) / 10 };
}

export type ProgressStats = {
  /** Finished interviews with a report, all of them (the chart only shows the last few). */
  finished: number;
  latest: { n: number; score: number; delta: number | null } | null;
  best: { n: number; score: number } | null;
  /** The mean score of the interviews on the chart. */
  average: number | null;
};

/** The four numbers on top of the progress card. */
export function progressStats(loops: LoopSummary[]): ProgressStats {
  const all = trendPoints(loops, Number.MAX_SAFE_INTEGER);
  if (all.length === 0) return { finished: 0, latest: null, best: null, average: null };
  const last = all[all.length - 1];
  const before = all.length > 1 ? all[all.length - 2] : null;
  const best = all.reduce((a, p) => (p.score > a.score ? p : a), all[0]);
  const shown = all.slice(-TREND_MAX);
  return {
    finished: all.length,
    latest: { n: last.n, score: last.score, delta: before ? last.score - before.score : null },
    best: { n: best.n, score: best.score },
    average: Math.round(shown.reduce((a, p) => a + p.score, 0) / shown.length),
  };
}
