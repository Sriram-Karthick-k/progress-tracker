import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { ReactNode } from "react";

/** `lift`: the card rises a little under the pointer (use it on cards that are links, not on every panel). */
export function Card({
  children,
  className = "",
  id,
  lift = false,
}: {
  children: ReactNode;
  className?: string;
  id?: string;
  lift?: boolean;
}) {
  return (
    <div
      id={id}
      className={`rounded-2xl border border-white/10 bg-gradient-to-b from-slate-900/70 to-slate-950/40 shadow-card ${lift ? "lift" : ""} ${className}`}
    >
      {children}
    </div>
  );
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <h3 className="mb-4 text-xs font-bold uppercase tracking-wider text-slate-400">
      {children}
    </h3>
  );
}

/**
 * The class of the box every page sits in: the same padding at every width and the whole width that is left beside the sidebar,
 * never a narrower column in the middle. (Pages with their own frame, the Notebook and the live rooms, do not use it.)
 */
export const PAGE = "px-4 py-6 sm:px-6 lg:px-10 lg:py-8";

/**
 * The one way back from a page that sits under another: always the first thing on the page, always this link, named after where it
 * goes. `flush` drops the space below it, for when it sits in a row with something else.
 */
export function BackLink({ href, children, flush = false }: { href: string; children: ReactNode; flush?: boolean }) {
  return (
    <Link href={href} className={`${flush ? "" : "mb-4 "}inline-flex min-h-[36px] items-center gap-1.5 text-sm font-medium text-slate-400 transition hover:text-white`}>
      <ArrowLeft size={15} aria-hidden /> {children}
    </Link>
  );
}

/** The top of a page: title and subtitle, with the page's actions beside them (below them on a phone). */
export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-7 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h1 className="text-2xl font-bold tracking-tight text-white">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-slate-400">{subtitle}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
