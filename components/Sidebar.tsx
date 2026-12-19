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

// The sidebar is built from four pieces so the Notebook's sidebar (components/notebook/NotebookShell.tsx)
// can use exactly the same look: the brand row, the search box, the navigation, and the footer.

/** The logo row. The collapse button shows only when `onHide` is given. */
export function SidebarBrand({ onHide }: { onHide?: () => void }) {
  return (
    <div className="mb-4 flex items-center gap-3 px-1">
      <div className="grid h-10 w-10 place-items-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 font-extrabold text-onaccent shadow-card">
        IP
      </div>
      <div className="min-w-0">
        <div className="text-sm font-semibold leading-tight text-white">Interview Prep</div>
        <div className="truncate text-xs text-slate-400">Sriram Karthick K</div>
      </div>
      {onHide && (
        <button
          onClick={onHide}
          aria-label="Collapse sidebar"
          title="Collapse sidebar"
          className="ml-auto grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-white/10 text-slate-400 transition hover:border-white/20 hover:text-white"
        >
          <PanelLeftClose size={16} />
        </button>
      )}
    </div>
  );
}

/** The "Search… ⌘K" box that opens the command palette. */
export function SidebarSearch({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <button
      onClick={() => {
        onNavigate?.();
        window.dispatchEvent(new Event("open-cmdk"));
      }}
      className="mb-2 flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-sm text-slate-500 transition hover:border-white/20 hover:text-slate-300"
    >
      <SearchIcon size={16} className="shrink-0" />
      <span className="flex-1 text-left">Search…</span>
      <kbd className="rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5 text-[10px]">⌘K</kbd>
    </button>
  );
}

/** Every page link, with the progress percentages. */
export function SidebarNav({ onNavigate }: { onNavigate?: () => void }) {
  const path = usePathname();
  const { get, ready } = useProgress();

  // the highlight behind the current page is one element that slides between links (layoutId), not a style per link.
  // Each SidebarNav is its own group: the Notebook's sidebar renders this too, and two highlights must not chase each other.
  const group = useId();

  const link = (
    href: string,
    label: string,
    Icon: LucideIcon,
    pct: number | null,
    active: boolean
  ) => (
    <Link
      key={href}
      href={href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={`relative flex items-center gap-3 rounded-xl border border-transparent px-3 py-2.5 text-sm font-medium transition-colors ${
        active ? "text-white" : "text-slate-400 hover:bg-white/[0.03] hover:text-slate-200"
      }`}
    >
      {active && (
        <motion.span
          layoutId="nav-active"
          aria-hidden
          transition={{ type: "spring", stiffness: 520, damping: 40 }}
          className="absolute inset-0 rounded-xl border border-white/10 bg-white/[0.06]"
        >
          <span className="absolute inset-y-2.5 left-0 w-[3px] rounded-full bg-indigo-400" />
        </motion.span>
      )}
      <Icon size={18} className="relative shrink-0" />
      <span className="relative flex-1">{label}</span>
      {pct !== null && ready && (
        <span className={`relative tabular-nums text-xs ${active ? "text-indigo-300" : "text-slate-600"}`}>
          {pct}%
        </span>
      )}
    </Link>
  );

  const lcPct = weightedPct(PROBLEMS.map((p) => get(p.id).status));

  return (
    <LayoutGroup id={group}>
      {link("/", "Dashboard", LayoutDashboard, null, path === "/")}
      {link("/plan", "Weekly Plan", CalendarCheck, null, path === "/plan")}
      {link("/activity", "Activity Log", History, null, path === "/activity")}
      {link("/notebook", "Notebook", BookText, null, path === "/notebook" || path.startsWith("/notebook/"))}
      {link("/lessons", "Video lessons", Clapperboard, null, path === "/lessons" || path.startsWith("/lessons/"))}
      {link("/practice", "Practice", Dumbbell, null, path === "/practice" || path.startsWith("/practice/"))}
      {link("/interview", "Interview", Mic, null, path === "/interview" || path.startsWith("/interview/"))}
      {link("/problems", "Problems", ListChecks, lcPct, path === "/problems")}
      {link("/resources", "Resources", Library, null, path === "/resources" || path.startsWith("/resources/"))}
      {link("/roadmap", "Roadmaps", GitBranch, null, path === "/roadmap" || path.startsWith("/roadmap/"))}
      {link("/notes", "Bookmarks", Bookmark, null, path === "/notes")}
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
