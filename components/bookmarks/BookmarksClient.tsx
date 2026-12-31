"use client";

import { useState } from "react";
import { Search, Flag } from "lucide-react";
import { Card, PageHeader, PAGE, Pagination, usePagination } from "@/components/ui";
import { EmptyState } from "@/components/ui/EmptyState";
import { ItemRow } from "@/components/progress/ItemRow";
import { RevisitFlag } from "@/components/progress/RevisitFlag";
import { useProgress } from "@/components/progress/ProgressProvider";
import { useFlagged } from "@/components/progress/useFlagged";
import type { NoteListing } from "@/lib/notes/notes";

type Filter = "ALL" | "LC" | "TOPIC" | "NOTE";

const FILTERS: { key: Filter; label: string }[] = [
  { key: "ALL", label: "All" },
  { key: "LC", label: "Problems" },
  { key: "TOPIC", label: "Topics" },
  { key: "NOTE", label: "Notes" },
];

export function BookmarksClient({ notes }: { notes: NoteListing[] }) {
  const { ready } = useProgress();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("ALL");

  const flagged = useFlagged(notes);

  const count = (k: Filter) => (k === "ALL" ? flagged.length : flagged.filter((i) => i.kind === k).length);

  const query = q.trim().toLowerCase();
  const shown = flagged.filter(
    (i) =>
      (filter === "ALL" || i.kind === filter) &&
      (!query || `${i.title} ${i.sub} ${i.kind}`.toLowerCase().includes(query))
  );

  const pager = usePagination(shown, { initialSize: 25, resetKey: `${filter}|${query}`, storageKey: "bookmarks" });

  return (
    <div className={PAGE}>
      <PageHeader
        title="Bookmarks"
        subtitle="Everything you've flagged to revisit: problems, topics and Notebook notes."
      />

      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative w-full sm:max-w-md sm:flex-1">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search your bookmarks…"
            className="w-full rounded-xl border border-white/10 bg-slate-900/70 py-2 pl-9 pr-3 text-sm text-slate-200 outline-none placeholder:text-slate-600 focus:border-indigo-500"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {FILTERS.map((f) => {
            const on = filter === f.key;
            return (
              <button
                key={f.key}
                onClick={() => setFilter(f.key)}
                aria-pressed={on}
                className={`rounded-lg border px-3 py-1.5 text-sm font-medium transition ${
                  on
                    ? "border-indigo-400/50 bg-indigo-500/15 text-white"
                    : "border-white/10 text-slate-400 hover:border-white/20 hover:text-slate-200"
                }`}
              >
                {f.label} <span className="ml-0.5 text-xs tabular-nums text-slate-500">{count(f.key)}</span>
              </button>
            );
          })}
        </div>
      </div>

      {shown.length === 0 ? (
        !ready ? (
          <Card className="px-4 py-16 text-center text-sm text-slate-500">Loading…</Card>
        ) : flagged.length === 0 ? (
          <EmptyState art="notes" title="No bookmarks yet">
            Hit the <Flag size={13} className="inline -translate-y-0.5 text-orange-400" /> flag on any problem, topic or note to bookmark it here.
          </EmptyState>
        ) : query ? (
          <EmptyState art="search" title={`No matches for “${q}”`}>
            Try a different word, or clear the search.
          </EmptyState>
        ) : (
          <EmptyState art="notes" title="Nothing flagged in this group yet">
            Switch to All to see everything you have flagged.
          </EmptyState>
        )
      ) : (
        <div className="stagger space-y-2">
          {pager.slice.map((i) => (
            <ItemRow key={i.id} item={i} right={<RevisitFlag id={i.id} />} />
          ))}
        </div>
      )}

      {shown.length > 0 && (
        <Pagination className="mt-4" page={pager.page} pageCount={pager.pageCount} total={pager.total} pageSize={pager.pageSize} onPage={pager.setPage} onPageSize={pager.setPageSize} noun="bookmarks" />
      )}
    </div>
  );
}
