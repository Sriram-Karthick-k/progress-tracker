"use client";

import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Search, SearchX, SlidersHorizontal, X } from "lucide-react";
import { EmptyState } from "@/components/EmptyState";
import { ProblemRow } from "./ProblemRow";
import { STATUSES, STATUS_META } from "@/lib/status";
import { PROBLEMS, PATTERN_ORDER } from "@/lib/seed-data";
import { usePracticeProblems } from "./usePracticeProblems";
import { useProgress } from "./ProgressProvider";

type Filters = {
  q: string;
  company: string;
  pattern: string;
  difficulty: string;
  status: string;
  practice: string;
};

const FILTER_KEYS: (keyof Filters)[] = ["q", "company", "pattern", "difficulty", "status", "practice"];

function fromParams(params: URLSearchParams): Filters {
  return {
    q: params.get("q") ?? "",
    company: params.get("company") ?? "",
    pattern: params.get("pattern") ?? "",
    difficulty: params.get("difficulty") ?? "",
    status: params.get("status") ?? "",
    practice: params.get("practice") ?? "",
  };
}

export function ProblemsClient() {
  const { get } = useProgress();
  // practice problems that are not built in are added to the list, and each problem knows its sessions
  const { extras, membership, blind } = usePracticeProblems();
  const blindSet = useMemo(() => new Set(blind), [blind]);
  // a practice problem stays blind until its practice note or the tracker says it is finished
  const isBlind = (p: { lcNumber: number; id: string }) => blindSet.has(p.lcNumber) && get(p.id).status !== "DONE";
  const all = useMemo(() => [...PROBLEMS, ...extras], [extras]);
  const practiceNumbers = useMemo(() => Array.from(new Set(Object.values(membership).flat())).sort((a, b) => a - b), [membership]);
  // Filters live in the URL: /problems?pattern=Two%20Pointers&difficulty=Hard&q=125
  // so refresh, back/forward, and shared links all restore the same view.
  const params = useSearchParams();
  const [f, setF] = useState<Filters>(() => fromParams(new URLSearchParams(params)));

  // If the URL changes from outside (deep link click, back/forward), adopt it.
  useEffect(() => {
    const next = fromParams(new URLSearchParams(params));
    setF((prev) => (FILTER_KEYS.every((k) => prev[k] === next[k]) ? prev : next));
  }, [params]);

  function update(patch: Partial<Filters>) {
    setF((prev) => {
      const next = { ...prev, ...patch };
      const sp = new URLSearchParams();
      FILTER_KEYS.forEach((k) => {
        if (next[k]) sp.set(k, next[k]);
      });
      const qs = sp.toString();
      // replaceState: persists without spamming history on every keystroke
      window.history.replaceState(null, "", qs ? `?${qs}` : window.location.pathname);
      return next;
    });
  }

  const hasFilters = FILTER_KEYS.some((k) => f[k] !== "");
  // on a phone the five dropdowns hide behind one "Filters" button (open while one is applied, so you can see what is on)
  const [open, setOpen] = useState(false);
  const applied = FILTER_KEYS.filter((k) => k !== "q" && f[k] !== "").length;
  const dropdowns = open || applied > 0;

  // keep the spreadsheet's drilling order rather than alphabetical
  const patterns = PATTERN_ORDER;
  const companies = useMemo(
    () =>
      Array.from(
        new Set(
          all.flatMap((p) => p.companies.split(",").map((s) => s.trim()).filter(Boolean))
        )
      ).sort(),
    [all]
  );

  const filtered = all.filter((p) => {
    if (f.practice && !(membership[p.lcNumber] ?? []).includes(Number(f.practice))) return false;
    // a cross-listed problem shows under either of its patterns
    // (a blind practice problem never matches a pattern filter: that would give away what it is)
    if (f.pattern && (isBlind(p) || (p.pattern !== f.pattern && !p.also.includes(f.pattern)))) return false;
    if (f.difficulty && p.difficulty !== f.difficulty) return false;
    if (f.status && get(p.id).status !== f.status) return false;
    if (f.company && !p.companies.includes(f.company)) return false;
    if (f.q) {
      const s = f.q.toLowerCase();
      const hay = (isBlind(p) ? `${p.title} ${p.lcNumber}` : `${p.title} ${p.lcNumber} ${p.group} ${p.mechanic}`).toLowerCase();
      if (!hay.includes(s)) return false;
    }
    return true;
  });

  const selectCls =
    "w-full min-w-0 rounded-xl border border-white/10 bg-slate-900/70 px-3 py-2 text-sm text-slate-200 outline-none transition hover:border-white/20 focus:border-indigo-500 sm:w-auto";

  return (
    <>
      <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-2.5">
        <div className="flex gap-2 sm:min-w-[220px] sm:flex-1">
        <div className="relative min-w-0 flex-1">
          <Search
            size={15}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500"
          />
          <input
            value={f.q}
            onChange={(e) => update({ q: e.target.value })}
            placeholder="Search title or number…"
            className="w-full rounded-xl border border-white/10 bg-slate-900/70 py-2 pl-9 pr-3 text-sm text-slate-200 outline-none placeholder:text-slate-600 focus:border-indigo-500"
          />
        </div>
        <button
          onClick={() => setOpen((o) => !o)}
          aria-expanded={dropdowns}
          className="relative inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl border border-white/10 bg-slate-900/70 px-3 text-sm font-medium text-slate-300 transition hover:border-white/20 sm:hidden"
        >
          <SlidersHorizontal size={15} /> Filters
          {applied > 0 && <span className="grid h-5 min-w-[1.25rem] place-items-center rounded-full bg-indigo-500 px-1 text-[11px] font-bold text-onaccent">{applied}</span>}
        </button>
        </div>
        <div className={`${dropdowns ? "grid" : "hidden"} grid-cols-2 gap-2 sm:contents`}>
        <select className={selectCls} value={f.company} onChange={(e) => update({ company: e.target.value })}>
          <option value="">All companies</option>
          {companies.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
        <select className={selectCls} value={f.pattern} onChange={(e) => update({ pattern: e.target.value })}>
          <option value="">All patterns</option>
          {patterns.map((p) => (
            <option key={p} value={p}>{p}</option>
          ))}
        </select>
        <select className={selectCls} value={f.difficulty} onChange={(e) => update({ difficulty: e.target.value })}>
          <option value="">All difficulties</option>
          {["Easy", "Medium", "Hard"].map((d) => (
            <option key={d} value={d}>{d}</option>
          ))}
        </select>
        <select className={selectCls} value={f.status} onChange={(e) => update({ status: e.target.value })}>
          <option value="">All statuses</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>{STATUS_META[s].label}</option>
          ))}
        </select>
        {practiceNumbers.length > 0 && (
          <select className={selectCls} value={f.practice} onChange={(e) => update({ practice: e.target.value })}>
            <option value="">All practice</option>
            {practiceNumbers.map((n) => (
              <option key={n} value={n}>Practice {n}</option>
            ))}
          </select>
        )}
        {hasFilters && (
          <button
            onClick={() => update({ q: "", company: "", pattern: "", difficulty: "", status: "", practice: "" })}
            className="inline-flex items-center justify-center gap-1 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-sm text-slate-400 transition hover:border-white/20 hover:text-slate-200"
            title="Clear all filters"
          >
            <X size={14} /> Clear
          </button>
        )}
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-b from-slate-900/70 to-slate-950/40 shadow-card">
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-slate-500">
          <span>{filtered.length} problems</span>
          <span className="hidden sm:inline">Confidence · Status · Flag</span>
        </div>
        {filtered.length === 0 ? (
          <EmptyState bare icon={SearchX} title="No problems match these filters">
            Loosen a filter or clear the search to see more.
          </EmptyState>
        ) : (
          filtered.map((p) => <ProblemRow key={p.id} p={p} sessions={membership[p.lcNumber]} blind={isBlind(p)} />)
        )}
      </div>
    </>
  );
}
