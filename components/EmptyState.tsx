import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { Illustration, type ArtName } from "@/components/ui/illustrations";

/**
 * What a list shows when there is nothing in it: a small drawn scene (or an icon), one line saying what is missing, one line on what to do,
 * and the action that does it. It eases in like the rest of the page. `bare` drops the panel for when it sits inside one that has its own.
 */
export function EmptyState({
  icon: Icon,
  art,
  title,
  children,
  action,
  bare = false,
  className = "",
}: {
  icon?: LucideIcon;
  art?: ArtName;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  bare?: boolean;
  className?: string;
}) {
  return (
    <div className={`enter grid place-items-center px-6 py-14 text-center ${bare ? "" : "rounded-2xl border border-white/[0.08] bg-white/[0.02]"} ${className}`}>
      {art ? (
        <Illustration name={art} />
      ) : Icon ? (
        <span className="grid h-12 w-12 place-items-center rounded-2xl bg-indigo-500/15 text-indigo-300">
          <Icon size={22} aria-hidden />
        </span>
      ) : null}
      <h3 className="mt-4 text-base font-semibold tracking-tight text-white">{title}</h3>
      {children && <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-slate-400">{children}</p>}
      {action && <div className="mt-5 flex flex-wrap items-center justify-center gap-2">{action}</div>}
    </div>
  );
}
