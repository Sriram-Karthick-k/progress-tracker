"use client";

import { useEffect, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { BookText, LayoutGrid, PanelLeft, X } from "lucide-react";
import { Segments, SegmentPill } from "@/components/Segments";
import { NotebookTree } from "@/components/notebook/NotebookTree";
import { LiveNotes } from "@/components/notebook/LiveNotes";
import { SearchJump } from "@/components/notebook/SearchJump";
import { ReadAloud } from "@/components/notebook/ReadAloud";
import { SidebarBrand, SidebarFooter, SidebarNav, SidebarSearch } from "@/components/Sidebar";
import { useKeepScroll } from "@/components/notebook/treeState";
import type { NoteNode } from "@/lib/notes";

const isDesktop = () => typeof window !== "undefined" && window.matchMedia("(min-width: 1024px)").matches;

// One segment of the Notes | Menu switch at the top of the desktop sidebar. The lighter patch behind the chosen one
// is a <SegmentPill> that slides across.
const seg = (on: boolean) =>
  `relative flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-medium transition-colors ${
    on ? "text-white" : "text-slate-400 hover:text-slate-200"
  }`;
const PILL = "rounded-lg bg-white/[0.08] shadow-sm";

export function NotebookShell({ tree, active, children }: { tree: NoteNode[]; active: string; children: ReactNode }) {
  const [open, setOpen] = useState(false); // mobile drawer
  const [collapsed, setCollapsed] = useState(false); // desktop sidebar hidden
  const [view, setView] = useState<"tree" | "menu">("tree"); // desktop sidebar: the notes, or the app menu
  const path = usePathname();
  const deskScroll = useKeepScroll<HTMLElement>();
  const drawerScroll = useKeepScroll<HTMLElement>();

  useEffect(() => setOpen(false), [path]);
  useEffect(() => setCollapsed(localStorage.getItem("notebookTreeCollapsed") === "1"), []);

  function setCollapsedPersist(v: boolean) {
    setCollapsed(v);
    localStorage.setItem("notebookTreeCollapsed", v ? "1" : "0");
  }
  function showContents() {
    if (isDesktop()) setCollapsedPersist(false);
    else setOpen(true);
  }

  const closeBtn = (
    <button onClick={() => setOpen(false)} aria-label="Close" className="grid h-7 w-7 place-items-center rounded-md text-slate-400 transition hover:text-white">
      <X size={16} />
    </button>
  );

  return (
    <div className="flex">
      <LiveNotes />
      <SearchJump />
      <ReadAloud />

      {/* desktop sidebar: the same frame as every other page's sidebar (logo + hide button, search, footer);
          the switch under the search box flips it between the notes and the app menu */}
      <aside
        {...deskScroll}
        className={`sticky top-0 hidden h-screen w-64 shrink-0 flex-col gap-1.5 overflow-y-auto border-r border-white/10 bg-slate-950/60 p-4 ${collapsed ? "lg:hidden" : "lg:flex"}`}
      >
        <SidebarBrand onHide={() => setCollapsedPersist(true)} />
        <SidebarSearch />
        <div role="tablist" aria-label="Sidebar" className="mb-2 grid grid-cols-2 gap-1 rounded-xl border border-white/10 bg-white/[0.03] p-1">
          <Segments>
            <button role="tab" aria-selected={view === "tree"} onClick={() => setView("tree")} className={seg(view === "tree")}>
              {view === "tree" && <SegmentPill className={PILL} />}
              <BookText size={14} className="relative shrink-0" /> <span className="relative">Notes</span>
            </button>
            <button role="tab" aria-selected={view === "menu"} onClick={() => setView("menu")} className={seg(view === "menu")}>
              {view === "menu" && <SegmentPill className={PILL} />}
              <LayoutGrid size={14} className="relative shrink-0" /> <span className="relative">Menu</span>
            </button>
          </Segments>
        </div>
        {view === "tree" ? (
          <NotebookTree tree={tree} active={active} />
        ) : (
          <div className="flex flex-col gap-1.5">
            <SidebarNav />
          </div>
        )}
        <div className="flex-1" />
        <SidebarFooter />
      </aside>

      {/* desktop: bring the sidebar back, same button as the app's own */}
      <button
        onClick={() => setCollapsedPersist(false)}
        aria-label="Show sidebar"
        className={`fixed left-3 top-3 z-40 hidden h-9 w-9 place-items-center rounded-lg border border-white/10 bg-slate-950/80 text-slate-300 backdrop-blur transition hover:text-white ${
          collapsed ? "lg:grid" : "lg:hidden"
        }`}
      >
        <PanelLeft size={18} />
      </button>

      {/* mobile drawer */}
      {open && <div className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm lg:hidden" onClick={() => setOpen(false)} aria-hidden />}
      <aside
        {...drawerScroll}
        className={`fixed inset-y-0 left-0 z-50 w-72 overflow-y-auto border-r border-white/10 bg-slate-950/95 p-3 backdrop-blur transition-transform duration-200 lg:hidden ${
          open ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <NotebookTree tree={tree} active={active} trailing={closeBtn} />
      </aside>

      <div className={`min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-10 lg:py-8 ${collapsed ? "lg:pl-16" : ""}`}>
        <button
          onClick={showContents}
          className="mb-4 inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] px-3 py-1.5 text-sm text-slate-300 transition hover:border-white/20 hover:text-white lg:hidden"
        >
          <PanelLeft size={15} /> Contents
        </button>
        {children}
      </div>
    </div>
  );
}
