import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

/**
 * What a list shows when there is nothing in it: a small icon, one line saying what is missing, and one line on what to do.
 * It eases in like the rest of the page. `bare` drops the dashed frame for when it sits inside a panel that has its own.
 */
export function EmptyState({ icon: Icon, title, children, bare = false, className = "" }: { icon: LucideIcon; title: string; children?: ReactNode; bare?: boolean; className?: string }) {
  return (
    <div className={`enter grid place-items-center px-6 py-12 text-center ${bare ? "" : "rounded-2xl border border-dashed border-white/15"} ${className}`}>
      <span className="grid h-11 w-11 place-items-center rounded-xl bg-indigo-500/15 text-indigo-300">
        <Icon size={20} aria-hidden />
      </span>
      <h3 className="mt-3 text-sm font-bold text-white">{title}</h3>
      {children && <p className="mt-1 max-w-sm text-sm leading-relaxed text-slate-400">{children}</p>}
    </div>
  );
}
