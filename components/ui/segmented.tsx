"use client";

import type { ReactNode } from "react";
import { cx } from "./cx";

export type SegmentOption<T extends string> = { value: T; label: ReactNode; count?: number };

/** A row of choices where exactly one is on: a filter, a view switch. Keyboard: arrow keys move, Tab leaves. */
export function Segmented<T extends string>({ value, onChange, options, label, size = "md", className }: { value: T; onChange: (value: T) => void; options: SegmentOption<T>[]; label: string; size?: "sm" | "md"; className?: string }) {
  const move = (dir: number, from: number) => {
    const next = options[(from + dir + options.length) % options.length];
    onChange(next.value);
  };
  return (
    <div role="radiogroup" aria-label={label} className={cx("inline-flex max-w-full items-center gap-0.5 overflow-x-auto rounded-xl border border-white/10 bg-white/[0.03] p-0.5", className)}>
      {options.map((o, i) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={on ? 0 : -1}
            onClick={() => onChange(o.value)}
            onKeyDown={(e) => {
              if (e.key === "ArrowRight" || e.key === "ArrowDown") (e.preventDefault(), move(1, i));
              else if (e.key === "ArrowLeft" || e.key === "ArrowUp") (e.preventDefault(), move(-1, i));
            }}
            className={cx(
              "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[0.6rem] font-semibold transition-colors duration-150",
              size === "sm" ? "h-8 px-3 text-xs" : "h-9 px-3.5 text-sm",
              on ? "bg-white/[0.1] text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.08)]" : "text-slate-400 hover:text-slate-200",
            )}
          >
            {o.label}
            {o.count !== undefined && <span className={cx("tabular-nums", size === "sm" ? "text-2xs" : "text-xs", on ? "text-slate-300" : "text-slate-500")}>{o.count}</span>}
          </button>
        );
      })}
    </div>
  );
}
