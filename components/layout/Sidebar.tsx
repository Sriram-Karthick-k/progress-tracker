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
  PanelLeftOpen,
  Search as SearchIcon,
  X,
  type LucideIcon,
} from "lucide-react";
import { PROBLEMS } from "@/lib/problems/seed-data";
import { weightedPct } from "@/lib/progress/status";
import { useProgress } from "../progress/ProgressProvider";
import { useAppearance } from "../appearance/AppearanceProvider";
import { ThemeToggle } from "../appearance/ThemeToggle";
import { SyncButton, timeAgo, type useNotesSync } from "../notebook/SyncButton";
import { NOTES_EDITABLE } from "../notebook/editable";
import { IconButton, Tip, type TipSide } from "@/components/ui";
import { Logo } from "./Logo";

// The app's menu, in its two shapes: a side menu (Sidebar) and a top bar (TopBar). Both are always in the page and list the same
// destinations; which one shows, how wide it is and how it opens is Appearance > Menu, done in CSS on the `nav-*`, `top-*` and
// `app-*` class names (lib/appearance/navCss.ts), so the right one is there on the first paint. A phone always gets the side menu, as a drawer.

type Sync = ReturnType<typeof useNotesSync>;

const openSearch = () => window.dispatchEvent(new Event("open-cmdk"));

/** Names an icon whose words are not on screen: on the free side of the menu, and only while the words are hidden. */
function nameSide(control: HTMLElement): TipSide | null {
  const words = control.querySelector("[data-name]");
  if (words && words.getClientRects().length > 0 && getComputedStyle(words).opacity !== "0") return null;
  const place = document.documentElement.dataset.nav;
  return place === "top" ? "bottom" : place === "right" ? "left" : "right";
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

/** The highlight behind the current page: one element that slides between links (layoutId), not a style per link. */
function ActivePill() {
  const { appearance } = useAppearance();
  const slide = appearance.navMotion === "instant" ? { duration: 0 } : { type: "spring" as const, stiffness: 520, damping: 42 };
  return <motion.span layoutId="nav-active" aria-hidden transition={slide} className="absolute inset-0 rounded-xl bg-white/[0.08] ring-1 ring-inset ring-white/[0.07]" />;
}

/** Every page link, grouped, with the progress percentage where there is one. */
function SidebarNav({ onNavigate }: { onNavigate?: () => void }) {
  const path = usePathname();
  const { get, ready } = useProgress();
  const group = useId(); // the side menu and the top bar each have their own highlight; they must not chase each other
  const lcPct = weightedPct(PROBLEMS.map((p) => get(p.id).status));

  return (
    <LayoutGroup id={group}>
      <nav aria-label="Main" className="flex flex-col">
        {NAV.map((g, i) => (
          <div key={g.label} className="mt-4 first:mt-0">
            <div className={`nav-group mb-1 px-3 text-xs font-medium text-slate-500 ${i === 0 ? "nav-group-first" : ""}`}>
              <span className="nav-label block truncate">{g.label}</span>
            </div>
            {g.items.map(({ href, label, Icon, progress, match }) => {
              const active = match(path);
              return (
                <Tip key={href} label={label} side={nameSide}>
                  <Link
                    href={href}
                    onClick={onNavigate}
                    aria-current={active ? "page" : undefined}
                    className={`relative flex h-10 items-center gap-3 overflow-hidden rounded-xl px-3 text-sm transition-colors ${active ? "font-semibold text-white" : "font-medium text-slate-400 hover:bg-white/[0.04] hover:text-slate-100"}`}
                  >
                    {/* the current page: one soft pill that slides between links; no edge bar, the icon takes the accent */}
                    {active && <ActivePill />}
                    <Icon size={18} className={`relative shrink-0 transition-colors ${active ? "text-indigo-400" : ""}`} />
                    <span data-name className="nav-label relative flex-1 truncate">
                      {label}
                    </span>
                    {progress && ready && <span className={`nav-label relative text-xs tabular-nums ${active ? "text-slate-300" : "text-slate-500"}`}>{lcPct}%</span>}
                  </Link>
                </Tip>
              );
            })}
          </div>
        ))}
      </nav>
    </LayoutGroup>
  );
}

/** What the notes sync is doing, as a colour and a few words. */
function syncState({ lastSyncTs, syncing, message, failed }: Sync) {
  // red = last sync failed, amber = never / more than a day, green = recent, blue = running
  const dot = syncing
    ? "animate-pulse bg-sky-400"
    : failed
      ? "bg-rose-400"
      : lastSyncTs === undefined || lastSyncTs === null || Date.now() - lastSyncTs > 86_400_000
        ? "bg-amber-400"
        : "bg-emerald-400";
  const line = syncing ? "Syncing…" : message || (lastSyncTs === undefined ? "Checking…" : lastSyncTs === null ? "Never synced" : `Synced ${timeAgo(lastSyncTs)}`);
  return { dot, line };
}

/** The bottom of the side menu: when the notes last synced (with the sync button) and the theme. One slim row; in the icon strip, one under the other. */
function SidebarFooter({ sync, onExpand }: { sync: Sync; onExpand: () => void }) {
  const { dot, line } = syncState(sync);
  return (
    <div
      className="nav-foot mt-2 flex items-center gap-2 border-t border-white/10 px-1 pt-3"
      title={`Progress saves to content/progress.json.${NOTES_EDITABLE ? " Notes auto-sync once a day, or sync any time." : " Use Sync to commit it with your notes."}`}
    >
      {NOTES_EDITABLE ? (
        <>
          <span className={`nav-dot h-2 w-2 shrink-0 rounded-full ${dot}`} />
          <span className={`nav-label nav-sync-text min-w-0 flex-1 truncate text-xs ${sync.failed ? "text-rose-300" : "text-slate-400"}`} title={line}>
            {line}
          </span>
          <span className="nav-sync shrink-0">
            <SyncButton syncing={sync.syncing} onClick={sync.sync} />
          </span>
        </>
      ) : (
        <span className="nav-label nav-sync-text flex-1 text-xs text-slate-500">Theme</span>
      )}
      <div className="nav-theme">
        <ThemeToggle iconOnly />
      </div>
      <span className="nav-label nav-theme-text hidden truncate text-xs text-slate-400">Theme</span>
      <span className="nav-expand hidden">
        <IconButton label="Show the full menu" size="sm" onClick={onExpand}>
          <PanelLeftOpen size={16} />
        </IconButton>
      </span>
    </div>
  );
}

export function Sidebar({
  mobileOpen,
  isStrip,
  sync,
  onClose,
  onToggle,
}: {
  mobileOpen: boolean;
  /** it is the icon strip now, so the button at its top brings the full menu back */
  isStrip: boolean;
  sync: Sync;
  /** the drawer on a phone: a link or the close button was pressed */
  onClose: () => void;
  onToggle: () => void;
}) {
  return (
    <aside className={`app-nav fixed inset-y-0 left-0 z-50 w-64 transition-transform duration-200 ${mobileOpen ? "translate-x-0" : "-translate-x-full"}`}>
      <div className="nav-panel flex h-full flex-col gap-1.5 border-r border-white/10 bg-slate-950/95 p-4 backdrop-blur lg:bg-slate-950/60">
        <div className="nav-brand mb-4 flex shrink-0 items-center gap-3 overflow-hidden px-1">
          <Logo size={40} className="shrink-0" />
          <div className="nav-label min-w-0">
            <div className="truncate text-sm font-semibold leading-tight tracking-tight text-white">Interview Prep</div>
            <div className="truncate text-xs text-slate-400">Sriram Karthick K</div>
          </div>
          <IconButton label="Close menu" onClick={onClose} className="ml-auto lg:hidden">
            <X size={17} />
          </IconButton>
          <span className="nav-toggle nav-label ml-auto hidden lg:inline-flex">
            <IconButton label={isStrip ? "Keep the menu open" : "Shrink to icons"} onClick={onToggle}>
              {isStrip ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
            </IconButton>
          </span>
        </div>

        <Tip label="Search (Ctrl K)" side={nameSide}>
          <button
            type="button"
            aria-label="Search"
            onClick={() => {
              onClose();
              openSearch();
            }}
            className="mb-3 flex h-10 w-full shrink-0 items-center gap-2.5 overflow-hidden rounded-xl border border-white/10 bg-white/[0.03] px-3 text-sm text-slate-400 transition hover:border-white/20 hover:bg-white/[0.06] hover:text-slate-200"
          >
            <SearchIcon size={16} className="shrink-0" />
            <span data-name className="nav-label flex-1 text-left">
              Search
            </span>
            <kbd className="nav-label rounded-md border border-white/10 bg-white/[0.04] px-1.5 py-0.5 font-sans text-2xs font-medium text-slate-400">⌘K</kbd>
          </button>
        </Tip>

        <div className="nav-scroll min-h-0 flex-1 overflow-y-auto overflow-x-hidden">
          <SidebarNav onNavigate={onClose} />
        </div>
        <SidebarFooter sync={sync} onExpand={onToggle} />
      </div>
    </aside>
  );
}

/** The same menu as a bar along the top. Names, icons or both, by Appearance > Menu and by how much room the window has. */
export function TopBar({ sync }: { sync: Sync }) {
  const path = usePathname();
  const group = useId();
  const { dot, line } = syncState(sync);
  return (
    <header className="app-top sticky top-0 z-40 hidden h-14 shrink-0 items-center gap-3 border-b border-white/10 bg-slate-950/80 px-4 backdrop-blur">
      <Link href="/" aria-label="Interview Prep, go to the Dashboard" className="shrink-0 rounded-lg">
        <Logo size={32} />
      </Link>
      <LayoutGroup id={group}>
        <nav aria-label="Main" className="flex min-w-0 flex-1 items-center overflow-x-auto [scrollbar-width:none]">
          {NAV.map((g, i) => (
            <div key={g.label} role="group" aria-label={g.label} className={`flex items-center gap-0.5 ${i ? "top-rule ml-2 border-l border-white/10 pl-2" : ""}`}>
              {g.items.map(({ href, label, Icon, match }) => {
                const active = match(path);
                return (
                  <Tip key={href} label={label} side={nameSide}>
                    <Link
                      href={href}
                      aria-label={label}
                      aria-current={active ? "page" : undefined}
                      className={`relative flex h-9 shrink-0 items-center gap-2 rounded-xl px-2.5 text-sm transition-colors ${active ? "font-semibold text-white" : "font-medium text-slate-400 hover:bg-white/[0.04] hover:text-slate-100"}`}
                    >
                      {active && <ActivePill />}
                      <Icon size={18} className={`top-icon relative shrink-0 ${active ? "text-indigo-400" : ""}`} />
                      <span data-name className="top-name relative whitespace-nowrap">
                        {label}
                      </span>
                    </Link>
                  </Tip>
                );
              })}
            </div>
          ))}
        </nav>
      </LayoutGroup>
      <div className="flex shrink-0 items-center gap-0.5">
        <IconButton label="Search (Ctrl K)" size="sm" onClick={openSearch}>
          <SearchIcon size={16} />
        </IconButton>
        {NOTES_EDITABLE && (
          <span className="relative" title={line}>
            <SyncButton syncing={sync.syncing} onClick={sync.sync} />
            <span className={`pointer-events-none absolute right-1.5 top-1.5 h-2 w-2 rounded-full ${dot}`} />
          </span>
        )}
        <ThemeToggle iconOnly />
      </div>
    </header>
  );
}
