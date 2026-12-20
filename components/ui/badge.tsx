import type { HTMLAttributes } from "react";
import { cx } from "./cx";

// Small labels: a status, a level, a count, a topic. One size set, one set of tones.
export type BadgeTone = "neutral" | "accent" | "success" | "warning" | "danger" | "info";

const TONE: Record<BadgeTone, string> = {
  neutral: "border-white/10 bg-white/[0.04] text-slate-300",
  accent: "border-indigo-400/30 bg-indigo-500/12 text-indigo-200",
  success: "border-emerald-400/30 bg-emerald-500/12 text-emerald-300",
  warning: "border-amber-400/30 bg-amber-500/12 text-amber-300",
  danger: "border-rose-400/30 bg-rose-500/12 text-rose-300",
  info: "border-sky-400/30 bg-sky-500/12 text-sky-300",
};

export function Badge({ tone = "neutral", className, children, ...rest }: { tone?: BadgeTone } & HTMLAttributes<HTMLSpanElement>) {
  return (
    <span className={cx("inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-2xs font-semibold leading-4", TONE[tone], className)} {...rest}>
      {children}
    </span>
  );
}
