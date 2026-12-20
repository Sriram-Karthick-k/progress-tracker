import { cx } from "./cx";

/** A grey block that pulses while the real thing loads. Size it with classes: `<Skeleton className="h-4 w-40" />`. */
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cx("animate-pulse rounded-md bg-white/[0.07]", className)} />;
}
