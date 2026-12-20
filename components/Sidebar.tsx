"use client";

import { useId } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutGroup, motion } from "framer-motion";
import {
  LayoutDashboard,
  ListChecks,
  GitBranch,
  Library,
  CalendarCheck,
  BookText,
  Clapperboard,
  Bookmark,
  History,
  Dumbbell,
  Mic,
  PanelLeftClose,
  Search as SearchIcon,
  type LucideIcon,
} from "lucide-react";
import { PROBLEMS } from "@/lib/seed-data";
import { weightedPct } from "@/lib/status";
import { useProgress } from "./ProgressProvider";
import { ThemeToggle } from "./ThemeToggle";
import { SyncButton, timeAgo, useNotesSync } from "./notebook/SyncButton";
import { NOTES_EDITABLE } from "./notebook/editable";
import { IconButton } from "@/components/ui";
import { Logo } from "./Logo";

// The sidebar is built from four pieces so the Notebook's sidebar (components/notebook/NotebookShell.tsx)
// can use exactly the same look: the brand row, the search box, the navigation, and the footer.

/** The logo row. The collapse button shows only when `onHide` is given. */
export function SidebarBrand({ onHide }: { onHide?: () => void }) {
  return (
    <div className="mb-4 flex items-center gap-3 px-1">
      <Logo size={40} className="shrink-0" />
      <div className="min-w-0">
        <div className="text-sm font-semibold leading-tight tracking-tight text-white">Interview Prep</div>
        <div className="truncate text-xs text-slate-400">Sriram Karthick K</div>
      </div>
      {onHide && (
        <IconButton label="Collapse sidebar" variant="ghost" onClick={onHide} className="ml-auto shrink-0">
          <PanelLeftClose size={17} />
        </IconButton>
      )}
    </div>
  );
}

/** The "Search… ⌘K" box that opens the command palette. */
export function SidebarSearch({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <button
      type="button"
      onClick={() => {
        onNavigate?.();
        window.dispatchEvent(new Event("open-cmdk"));
      }}
      className="mb-3 flex h-10 w-full items-center gap-2.5 rounded-xl border border-white/10 bg-white/[0.03] px-3 text-sm text-slate-400 transition hover:border-white/20 hover:bg-white/[0.06] hover:text-slate-200"
    >
      <SearchIcon size={16} className="shrink-0" />
      <span className="flex-1 text-left">Search</span>
      <kbd className="rounded-md border border-white/10 bg-white/[0.04] px-1.5 py-0.5 font-sans text-2xs font-medium text-slate-400">⌘K</kbd>
    </button>
  );
}

type NavItem = { href: string; label: string; Icon: LucideIcon; /** show the share of problems done beside the label */ progress?: boolean; match: (path: string) => boolean };
const under = (base: string) => (path: string) => path === base || path.startsWith(`${base}/`);

/** The destinations, in four groups: what to do today, what to learn from, what to practise with, and what to look back on. */
const NAV: { label: string; items: NavItem[] }[] = [
  {
    label: "Today",
    items: [
      { href: "/", label: "Dashboard", Icon: LayoutDashboard, match: (p) => p === "/" },
      { href: "/plan", label: "Weekly Plan", Icon: CalendarCheck, match: (p) => p === "/plan" },
    ],
  },
  {
    label: "Learn",
    items: [
      { href: "/notebook", label: "Notebook", Icon: BookText, match: under("/notebook") },
      { href: "/lessons", label: "Video lessons", Icon: Clapperboard, match: under("/lessons") },
      { href: "/resources", label: "Resources", Icon: Library, match: under("/resources") },
      { href: "/roadmap", label: "Roadmaps", Icon: GitBranch, match: under("/roadmap") },
    ],
  },
  {
    label: "Practice",
    items: [
      { href: "/practice", label: "Practice", Icon: Dumbbell, match: under("/practice") },
      { href: "/problems", label: "Problems", Icon: ListChecks, progress: true, match: (p) => p === "/problems" },
      { href: "/interview", label: "Interview", Icon: Mic, match: under("/interview") },
    ],
  },
  {
    label: "Review",
    items: [
      { href: "/activity", label: "Activity Log", Icon: History, match: (p) => p === "/activity" },
      { href: "/notes", label: "Bookmarks", Icon: Bookmark, match: (p) => p === "/notes" },
    ],
  },
];

/** Every page link, grouped, with the progress percentage where there is one. */
export function SidebarNav({ onNavigate }: { onNavigate?: () => void }) {
  const path = usePathname();
  const { get, ready } = useProgress();

  // the highlight behind the current page is one element that slides between links (layoutId), not a style per link.
  // Each SidebarNav is its own group: the Notebook's sidebar renders this too, and two highlights must not chase each other.
  const group = useId();
  const lcPct = weightedPct(PROBLEMS.map((p) => get(p.id).status));

  return (
    <LayoutGroup id={group}>
      <nav aria-label="Main" className="flex flex-col">
        {NAV.map((g) => (
          <div key={g.label} className="mt-4 first:mt-0">
            <div className="mb-1 px-3 text-xs font-medium text-slate-500">{g.label}</div>
            {g.items.map(({ href, label, Icon, progress, match }) => {
              const active = match(path);
              return (
                <Link
                  key={href}
                  href={href}
                  onClick={onNavigate}
                  aria-current={active ? "page" : undefined}
                  className={`relative flex h-10 items-center gap-3 rounded-xl px-3 text-sm transition-colors ${active ? "font-semibold text-white" : "font-medium text-slate-400 hover:bg-white/[0.04] hover:text-slate-100"}`}
                >
                  {/* the current page: one soft pill that slides between links; no edge bar, the icon takes the accent */}
                  {active && <motion.span layoutId="nav-active" aria-hidden transition={{ type: "spring", stiffness: 520, damping: 42 }} className="absolute inset-0 rounded-xl bg-white/[0.08] ring-1 ring-inset ring-white/[0.07]" />}
                  <Icon size={18} className={`relative shrink-0 transition-colors ${active ? "text-indigo-400" : ""}`} />
                  <span className="relative flex-1 truncate">{label}</span>
                  {progress && ready && <span className={`relative text-xs tabular-nums ${active ? "text-slate-300" : "text-slate-500"}`}>{lcPct}%</span>}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>
    </LayoutGroup>
  );
}

/** One card at the bottom of the sidebar: when the notes last synced (with the sync button) and the theme. */
export function SidebarFooter() {
  const { lastSyncTs, syncing, message, failed, sync } = useNotesSync();

  // dot: red = last sync failed, amber = never / more than a day, green = recent, blue = running
  const dot = syncing
    ? "animate-pulse bg-sky-400"
    : failed
      ? "bg-rose-400"
      : lastSyncTs === undefined || lastSyncTs === null || Date.now() - lastSyncTs > 86_400_000
        ? "bg-amber-400"
        : "bg-emerald-400";
  const line = syncing ? "Syncing…" : message || (lastSyncTs === undefined ? "Checking…" : lastSyncTs === null ? "Never synced" : `Synced ${timeAgo(lastSyncTs)}`);

  // one slim row: sync status on the left, two small icon buttons on the right
  return (
    <div
      className="mt-2 flex items-center gap-2 border-t border-white/10 px-1 pt-3"
      title={`Progress saves to content/progress.json.${NOTES_EDITABLE ? " Notes auto-sync once a day, or sync any time." : " Use Sync to commit it with your notes."}`}
    >
      {NOTES_EDITABLE ? (
        <>
          <span className={`h-2 w-2 shrink-0 rounded-full ${dot}`} />
          <span className={`min-w-0 flex-1 truncate text-xs ${failed ? "text-rose-300" : "text-slate-400"}`} title={line}>
            {line}
          </span>
          <SyncButton syncing={syncing} onClick={sync} />
        </>
      ) : (
        <span className="flex-1 text-xs text-slate-500">Theme</span>
      )}
      <ThemeToggle iconOnly />
    </div>
  );
}

export function Sidebar({
  mobileOpen = false,
  collapsed = false,
  onNavigate,
  onHide,
}: {
  mobileOpen?: boolean;
  collapsed?: boolean;
  onNavigate?: () => void;
  onHide?: () => void;
}) {
  return (
    <aside
      className={`fixed inset-y-0 left-0 z-50 flex h-screen w-64 shrink-0 flex-col gap-1.5 overflow-y-auto border-r border-white/10 bg-slate-950/95 p-4 backdrop-blur transition-transform duration-200 ${
        mobileOpen ? "translate-x-0" : "-translate-x-full"
      } ${collapsed ? "lg:hidden" : "lg:sticky lg:top-0 lg:z-auto lg:flex lg:translate-x-0 lg:bg-slate-950/60"}`}
    >
      <SidebarBrand onHide={onHide} />
      <SidebarSearch onNavigate={onNavigate} />
      <SidebarNav onNavigate={onNavigate} />
      <div className="flex-1" />
      <SidebarFooter />
    </aside>
  );
}
