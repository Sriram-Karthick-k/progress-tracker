"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Search, SlidersHorizontal, X } from "lucide-react";
import { EmptyState } from "@/components/ui/EmptyState";
import { ProblemRow } from "./ProblemRow";
import { STATUSES, STATUS_META } from "@/lib/progress/status";
import { PROBLEMS, PATTERN_ORDER } from "@/lib/problems/seed-data";
import { usePracticeProblems } from "./usePracticeProblems";
import { useProgress } from "../progress/ProgressProvider";
import { Button, Input, Pagination, Select, usePagination } from "@/components/ui";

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

  const options = {
    company: [{ value: "", label: "All companies" }, ...companies.map((c) => ({ value: c, label: c }))],
    pattern: [{ value: "", label: "All patterns" }, ...patterns.map((p) => ({ value: p, label: p }))],
    difficulty: [{ value: "", label: "All levels" }, ...["Easy", "Medium", "Hard"].map((d) => ({ value: d, label: d }))],
    status: [{ value: "", label: "All statuses" }, ...STATUSES.map((st) => ({ value: st, label: STATUS_META[st].label }))],
    practice: [{ value: "", label: "All practice" }, ...practiceNumbers.map((n) => ({ value: String(n), label: `Practice ${n}` }))],
  };

  // 25 problems at a time (or 50, or 100): the page you are on starts again whenever a filter changes
  const pager = usePagination(filtered, { initialSize: 25, resetKey: JSON.stringify(f), storageKey: "problems" });
  const card = useRef<HTMLDivElement>(null);
  const goTo = (p: number) => {
    pager.setPage(p);
    requestAnimationFrame(() => card.current?.scrollIntoView({ block: "start", behavior: "smooth" }));
  };

  return (
    <>
      {/* the filters stay in view while the list scrolls under them */}
      <div className="sticky top-14 z-20 -mx-4 mb-4 bg-[rgb(var(--c-bg)/0.88)] px-4 pb-3 pt-2 backdrop-blur sm:-mx-6 sm:px-6 lg:top-[var(--nav-top,0px)] lg:-mx-10 lg:px-10">
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-2.5">
          <div className="flex gap-2 sm:min-w-[200px] sm:flex-1">
            <div className="relative min-w-0 flex-1">
              <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" aria-hidden />
              <Input value={f.q} onChange={(e) => update({ q: e.target.value })} placeholder="Search title or number" aria-label="Search problems" className="pl-9" />
            </div>
            <Button onClick={() => setOpen((o) => !o)} aria-expanded={dropdowns} icon={<SlidersHorizontal size={15} aria-hidden />} className="shrink-0 sm:hidden">
              Filters
              {applied > 0 && <span className="grid h-5 min-w-[1.25rem] place-items-center rounded-full bg-indigo-500 px-1 text-2xs font-bold text-onaccent">{applied}</span>}
            </Button>
          </div>
          <div className={`${dropdowns ? "grid" : "hidden"} grid-cols-2 gap-2 sm:contents`}>
            <Select label="Company" value={f.company} onValueChange={(v) => update({ company: v })} options={options.company} className="sm:w-40" />
            <Select label="Pattern" value={f.pattern} onValueChange={(v) => update({ pattern: v })} options={options.pattern} className="sm:w-44" />
            <Select label="Level" value={f.difficulty} onValueChange={(v) => update({ difficulty: v })} options={options.difficulty} className="sm:w-32" />
            <Select label="Status" value={f.status} onValueChange={(v) => update({ status: v })} options={options.status} className="sm:w-36" />
            {practiceNumbers.length > 0 && <Select label="Practice session" value={f.practice} onValueChange={(v) => update({ practice: v })} options={options.practice} className="sm:w-36" />}
            {hasFilters && (
              <Button variant="ghost" onClick={() => update({ q: "", company: "", pattern: "", difficulty: "", status: "", practice: "" })} icon={<X size={15} aria-hidden />}>
                Clear
              </Button>
            )}
          </div>
        </div>
      </div>

      <div className="mb-2 flex items-baseline justify-between px-1 text-sm text-slate-400">
        <span>
          <span className="font-semibold tabular-nums text-white">{filtered.length}</span> {filtered.length === 1 ? "problem" : "problems"}
          {hasFilters && <span className="text-slate-500"> of {all.length}</span>}
        </span>
      </div>

      <div ref={card} className="scroll-mt-44 overflow-hidden rounded-2xl border border-white/[0.08] bg-gradient-to-b from-slate-900/60 to-slate-950/30 shadow-card">
        {filtered.length === 0 ? (
          <EmptyState bare art="search" title="No problems match these filters">
            Loosen a filter or clear the search to see more.
          </EmptyState>
        ) : (
          pager.slice.map((p) => <ProblemRow key={p.id} p={p} sessions={membership[p.lcNumber]} blind={isBlind(p)} />)
        )}
      </div>

      <Pagination className="mt-4" page={pager.page} pageCount={pager.pageCount} total={pager.total} pageSize={pager.pageSize} onPage={goTo} onPageSize={pager.setPageSize} noun="problems" />
    </>
  );
}
