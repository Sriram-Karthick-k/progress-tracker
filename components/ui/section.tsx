import type { ReactNode } from "react";
import { cx } from "./cx";

/** The title of a block of a page: sentence case, one size, with a count and an action beside it when there are any. */
export function SectionHeading({ children, count, action, className }: { children: ReactNode; count?: number | string; action?: ReactNode; className?: string }) {
  return (
    <div className={cx("mb-3 flex items-center justify-between gap-3", className)}>
      <h2 className="flex min-w-0 items-baseline gap-2 text-base font-semibold tracking-tight text-white">
        <span className="truncate">{children}</span>
        {count !== undefined && <span className="text-sm font-medium tabular-nums text-slate-500">{count}</span>}
      </h2>
      {action && <div className="flex shrink-0 items-center gap-2">{action}</div>}
    </div>
  );
}

/** The small line above a title ("Practice 15 · MySQL"): used once per card at most. */
export function Overline({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx("text-2xs font-semibold uppercase tracking-[0.08em] text-slate-500", className)}>{children}</div>;
}
