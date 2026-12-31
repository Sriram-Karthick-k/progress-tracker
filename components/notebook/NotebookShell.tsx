"use client";

import { useEffect, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { PanelLeft, PanelLeftClose, X } from "lucide-react";
import { NotebookTree } from "@/components/notebook/NotebookTree";
import { LiveNotes } from "@/components/notebook/LiveNotes";
import { SearchJump } from "@/components/notebook/SearchJump";
import { ReadAloud } from "@/components/notebook/ReadAloud";
import { useKeepScroll } from "@/components/notebook/treeState";
import type { NoteNode } from "@/lib/notes/notes";
import { IconButton, Button } from "@/components/ui";

const isDesktop = () => typeof window !== "undefined" && window.matchMedia("(min-width: 1024px)").matches;

export function NotebookShell({ tree, active, children }: { tree: NoteNode[]; active: string; children: ReactNode }) {
  const [open, setOpen] = useState(false); // mobile drawer
  const [collapsed, setCollapsed] = useState(false); // desktop notes panel hidden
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
    <IconButton label="Close" size="sm" onClick={() => setOpen(false)} >
      <X size={16} />
    </IconButton>
  );

  return (
    <div className="flex">
      <LiveNotes />
      <SearchJump />
      <ReadAloud />

      {/* desktop: the notes panel, nothing but notes. The app's own menu is beside or above it, the same as on every page */}
      <aside
        aria-label="Notes"
        {...deskScroll}
        className={`sticky top-[var(--nav-top,0px)] hidden h-[calc(100vh-var(--nav-top,0px))] w-64 shrink-0 overflow-y-auto border-r border-white/10 bg-slate-950/60 px-4 py-3 ${collapsed ? "" : "lg:block"}`}
      >
        <NotebookTree
          tree={tree}
          active={active}
          trailing={
            <IconButton label="Hide notes" size="sm" onClick={() => setCollapsedPersist(true)}>
              <PanelLeftClose size={15} />
            </IconButton>
          }
        />
      </aside>

      {/* desktop: bring the notes panel back, from the place it was in */}
      {collapsed && (
        <div className="hidden shrink-0 pl-3 lg:block">
          <IconButton label="Show notes" variant="secondary" size="sm" onClick={() => setCollapsedPersist(false)} className="sticky top-[calc(0.75rem+var(--nav-top,0px))] mt-3">
            <PanelLeft size={18} />
          </IconButton>
        </div>
      )}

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

      <div className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-10 lg:py-8">
        <Button size="sm" onClick={showContents} className="mb-4 lg:hidden">
          <PanelLeft size={15} /> Contents
        </Button>
        {children}
      </div>
    </div>
  );
}
