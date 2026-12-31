"use client";

import { useEffect, useRef, useState } from "react";
import { Flame } from "lucide-react";
import { loadActivity, localDayKey, ActivityMap } from "@/lib/progress/progress";
import { Card, SectionTitle } from "../ui";

const GAP = 3; // px between cells
const CELL = 14; // the cell size the grid aims for; the real size stretches so the grid fills the card
const LABEL_W = 30; // weekday label column
const MIN_WEEKS = 12;
const MAX_WEEKS = 53;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAY_LABELS = ["Mon", "", "Wed", "", "Fri", "", ""]; // rows run Monday to Sunday

// one colour at five strengths, so every theme gets a matching scale (no mixed greys and greens)
const LEVEL_CLS = ["bg-white/[0.05]", "bg-indigo-500/25", "bg-indigo-500/50", "bg-indigo-500/75", "bg-indigo-500"];
const level = (n: number) => (n <= 0 ? 0 : n < 2 ? 1 : n < 4 ? 2 : n < 8 ? 3 : 4); // 1, 2-3, 4-7, 8+

type Cell = { key: string; count: number; future: boolean; today: boolean; label: string };

/** GitHub-style activity heatmap and current streak, from the activity log. The grid fills the card: wider card, more weeks. */
export function Heatmap() {
  const [activity, setActivity] = useState<ActivityMap | null>(null);
  const [weeks, setWeeks] = useState(26);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const refresh = () => setActivity({ ...loadActivity() });
    refresh(); // store hydrates async from content/progress.json…
    window.addEventListener("prep-activity", refresh); // …and pings this when ready/updated
    return () => window.removeEventListener("prep-activity", refresh);
  }, []);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const fit = () => setWeeks(Math.max(MIN_WEEKS, Math.min(MAX_WEEKS, Math.floor((el.clientWidth - LABEL_W + GAP) / (CELL + GAP)))));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const act = activity ?? {};
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const todayKey = localDayKey(todayStart);

  // streak: consecutive days with activity, ending today (or yesterday while today is still empty)
  let streak = 0;
  const cursor = new Date(todayStart);
  if (!act[localDayKey(cursor)]) cursor.setDate(cursor.getDate() - 1);
  while (act[localDayKey(cursor)]) {
    streak++;
    cursor.setDate(cursor.getDate() - 1);
  }

  // grid: columns = weeks (oldest to newest), rows = Monday to Sunday; the last column holds this week
  const dow = (todayStart.getDay() + 6) % 7; // Monday = 0
  const first = new Date(todayStart.getFullYear(), todayStart.getMonth(), todayStart.getDate() - dow - (weeks - 1) * 7);
  const cols: Cell[][] = [];
  let total = 0;
  let activeDays = 0;
  for (let w = 0; w < weeks; w++) {
    const col: Cell[] = [];
    for (let r = 0; r < 7; r++) {
      const date = new Date(first.getFullYear(), first.getMonth(), first.getDate() + w * 7 + r);
      const key = localDayKey(date);
      const future = date > todayStart;
      const count = future ? 0 : act[key] ?? 0;
      if (count > 0) {
        total += count;
        activeDays++;
      }
      const day = date.toLocaleDateString("en", { weekday: "short", day: "numeric", month: "short" });
      col.push({ key, count, future, today: key === todayKey, label: `${day}: ${count} update${count === 1 ? "" : "s"}` });
    }
    cols.push(col);
  }

  // a month name above the first column that starts a new month (skipped when it would crowd the previous one)
  const months: { col: number; name: string }[] = [];
  let lastMonth = -1;
  let lastCol = -10;
  cols.forEach((col, i) => {
    const m = Number(col[0].key.slice(5, 7)) - 1;
    if (m !== lastMonth) {
      if (i - lastCol >= 3) {
        months.push({ col: i, name: MONTHS[m] });
        lastCol = i;
      }
      lastMonth = m;
    }
  });

  return (
    <Card className="flex flex-col p-5">
      <div className="flex items-center justify-between">
        <SectionTitle>Activity</SectionTitle>
        <div
          className={`mb-4 inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-bold ${
            streak > 0
              ? "border-orange-500/40 bg-orange-500/10 text-orange-300"
              : "border-white/10 bg-white/[0.03] text-slate-500"
          }`}
        >
          <Flame size={13} />
          {streak} day streak
        </div>
      </div>

      <div ref={box} className="my-auto w-full">
        <div
          className="grid text-2xs leading-none text-slate-500"
          style={{ gridTemplateColumns: `${LABEL_W}px repeat(${weeks}, minmax(0, 1fr))`, gap: GAP }}
        >
          {months.map((m) => (
            <span key={m.col} className="whitespace-nowrap pb-1" style={{ gridColumn: m.col + 2, gridRow: 1 }}>
              {m.name}
            </span>
          ))}
          {DAY_LABELS.map((d, r) => (
            <span key={r} className="flex items-center" style={{ gridColumn: 1, gridRow: r + 2 }}>
              {d}
            </span>
          ))}
          {cols.map((col, w) =>
            col.map((c, r) =>
              c.future ? null : (
                <div
                  key={c.key}
                  title={c.label}
                  className={`aspect-square rounded-[3px] ${LEVEL_CLS[level(c.count)]} ${c.today ? "ring-1 ring-slate-400" : ""}`}
                  style={{ gridColumn: w + 2, gridRow: r + 2 }}
                />
              )
            )
          )}
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-2xs text-slate-500">
        <span>
          last {weeks} weeks · {total} updates · {activeDays} active day{activeDays === 1 ? "" : "s"}
        </span>
        <span className="flex items-center gap-1">
          less
          {LEVEL_CLS.map((cls, i) => (
            <span key={i} className={`h-2.5 w-2.5 rounded-[3px] ${cls}`} />
          ))}
          more
        </span>
      </div>
    </Card>
  );
}
