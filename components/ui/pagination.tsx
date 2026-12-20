"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button, IconButton } from "./button";
import { cx } from "./cx";
import { Select } from "./select";
import { pageNumbers } from "./pageNumbers";

// Long lists are never drawn whole. Two ways, by what the list is:
//   Pagination + usePagination   a table you search and jump around in (Problems, Bookmarks): pages, with a choice of rows per page
//   LoadMore + useInfinite       a feed you read down (sessions, history, words): the next batch appears as you reach the end,
//                                and there is a button for anyone who would rather press it

export { pageNumbers };

/**
 * The page you are on and the slice of `items` that belongs to it. Going back to page 1 whenever `resetKey` changes (the filters did), and the
 * rows per page are remembered in this browser under `storageKey`.
 */
export function usePagination<T>(items: T[], { initialSize = 25, resetKey = "", storageKey }: { initialSize?: number; resetKey?: string; storageKey?: string } = {}) {
  const [pageSize, setSize] = useState(initialSize);
  const [page, setPage] = useState(1);
  useEffect(() => {
    if (!storageKey) return;
    const saved = Number(localStorage.getItem(`pager.${storageKey}`));
    if (saved > 0) setSize(saved);
  }, [storageKey]);
  useEffect(() => setPage(1), [resetKey, pageSize]);
  const pageCount = Math.max(1, Math.ceil(items.length / pageSize));
  const at = Math.min(page, pageCount);
  const setPageSize = (n: number) => {
    setSize(n);
    if (storageKey) localStorage.setItem(`pager.${storageKey}`, String(n));
  };
  return { page: at, setPage, pageSize, setPageSize, pageCount, total: items.length, slice: items.slice((at - 1) * pageSize, at * pageSize) };
}

export function Pagination({
  page,
  pageCount,
  total,
  pageSize,
  onPage,
  onPageSize,
  sizes = [25, 50, 100],
  noun = "items",
  className,
}: {
  page: number;
  pageCount: number;
  total: number;
  pageSize: number;
  onPage: (page: number) => void;
  onPageSize?: (size: number) => void;
  sizes?: number[];
  noun?: string;
  className?: string;
}) {
  if (total === 0) return null;
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  return (
    <nav aria-label="Pages" className={cx("flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between", className)}>
      <div className="flex flex-wrap items-center gap-3 text-sm text-slate-400">
        <span>
          Showing <span className="font-semibold tabular-nums text-white">{from}–{to}</span> of <span className="tabular-nums">{total}</span> {noun}
        </span>
        {onPageSize && (
          <div className="w-36">
            <Select size="sm" label="Rows per page" value={String(pageSize)} onValueChange={(v) => onPageSize(Number(v))} options={sizes.map((n) => ({ value: String(n), label: `${n} per page` }))} />
          </div>
        )}
      </div>
      {pageCount > 1 && (
        <div className="flex items-center gap-1">
          <IconButton label="Previous page" size="sm" variant="secondary" disabled={page <= 1} onClick={() => onPage(page - 1)}>
            <ChevronLeft size={16} aria-hidden />
          </IconButton>
          <div className="hidden items-center gap-1 px-1 sm:flex">
            {pageNumbers(page, pageCount).map((n, i) =>
              n === "…" ? (
                <span key={`gap${i}`} className="px-1 text-slate-600" aria-hidden>
                  …
                </span>
              ) : (
                <button
                  key={n}
                  type="button"
                  onClick={() => onPage(n)}
                  aria-label={`Page ${n}`}
                  aria-current={n === page ? "page" : undefined}
                  className={cx("h-9 min-w-9 rounded-lg px-2 text-sm font-semibold tabular-nums transition-colors", n === page ? "bg-white/[0.1] text-white ring-1 ring-inset ring-white/[0.08]" : "text-slate-400 hover:bg-white/[0.05] hover:text-white")}
                >
                  {n}
                </button>
              ),
            )}
          </div>
          <span className="px-2 text-sm tabular-nums text-slate-400 sm:hidden">
            Page {page} of {pageCount}
          </span>
          <IconButton label="Next page" size="sm" variant="secondary" disabled={page >= pageCount} onClick={() => onPage(page + 1)}>
            <ChevronRight size={16} aria-hidden />
          </IconButton>
        </div>
      )}
    </nav>
  );
}

/** How many of `total` rows are drawn now: `batch` more each time the end comes into view (or `showMore` is called). Starts again when `resetKey` changes. */
export function useInfinite(total: number, batch = 12, resetKey = "") {
  const [count, setCount] = useState(batch);
  const sentinel = useRef<HTMLDivElement>(null);
  useEffect(() => setCount(batch), [resetKey, batch]);
  const more = count < total;
  useEffect(() => {
    const el = sentinel.current;
    if (!more || !el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver((entries) => entries[0].isIntersecting && setCount((c) => Math.min(total, c + batch)), { rootMargin: "320px" });
    io.observe(el);
    return () => io.disconnect(); // re-armed after each batch, so a tall screen keeps filling until it is full
  }, [more, total, batch, count]);
  return { shown: Math.min(count, total), more, sentinel, showMore: () => setCount((c) => Math.min(total, c + batch)) };
}

/** The end of an incrementally drawn list: the marker the browser watches, how far you are, and a button for the next batch. */
export function LoadMore({ more, shown, total, sentinel, onMore, className }: { more: boolean; shown: number; total: number; sentinel: React.RefObject<HTMLDivElement>; onMore: () => void; className?: string }) {
  if (!more) return null;
  return (
    <div ref={sentinel} className={cx("flex flex-col items-center gap-2 py-5", className)}>
      <span className="text-xs tabular-nums text-slate-500">
        Showing {shown} of {total}
      </span>
      <Button size="sm" onClick={onMore}>
        Show more
      </Button>
    </div>
  );
}
