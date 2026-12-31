"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { Menu, Search } from "lucide-react";
import { Sidebar, TopBar } from "@/components/layout/Sidebar";
import { useAppearance } from "@/components/appearance/AppearanceProvider";
import { useNotesSync } from "@/components/notebook/SyncButton";
import { Logo } from "@/components/layout/Logo";
import { currentMotion } from "@/lib/appearance/appearance";
import { IconButton } from "@/components/ui";

const FULL_KEY = "nav.full"; // the width the menu had before it was shrunk to icons, so the same button brings it back

// App frame: the menu (a side menu or a top bar, Appearance > Menu) beside or above the page, and on a phone a top strip with a drawer.
// The menu is the same in the Notebook, in the same place: the notes have a panel of their own next to it (NotebookShell).
// Only a live interview round takes the whole screen (the room has its own top bar with a way back).
export function AppShell({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false); // mobile drawer
  const { appearance, update } = useAppearance();
  const sync = useNotesSync();
  const path = usePathname();
  const inNotebook = path === "/notebook" || path.startsWith("/notebook/");
  const inLiveRound = /^\/interview\/\d+\/live\/?$/.test(path);
  const stage = inNotebook || inLiveRound; // pages that bring their own frame

  useEffect(() => setOpen(false), [path]);

  // Each page eases in as you navigate. Done on the existing <main> (not by remounting it), so the layouts and
  // client state below it, like the Notebook's open folders, are left alone. The Notebook and a live round bring
  // their own frame and change "page" on every click, so they are skipped. Follows Appearance > Motion.
  const main = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = main.current;
    const motion = currentMotion();
    if (!el || stage || motion === "off") return;
    const calm = motion === "calm";
    const a = el.animate(
      calm ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, transform: "translateY(8px)" }, { opacity: 1, transform: "none" }],
      { duration: calm ? 160 : 320, easing: "cubic-bezier(0.22, 0.7, 0.2, 1)" }
    );
    return () => a.cancel();
  }, [path, stage]);

  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);

  // the button on the menu itself: shrink to icons, or bring the full menu back. In the Notebook it speaks for the Notebook only.
  const isStrip = appearance.navSize === "icons" || (inNotebook && appearance.navNotes === "icons");
  function toggleStrip() {
    if (!isStrip && inNotebook) return update({ navNotes: "icons" });
    if (!isStrip) {
      localStorage.setItem(FULL_KEY, appearance.navSize);
      return update({ navSize: "icons" });
    }
    update({
      navSize: appearance.navSize !== "icons" ? appearance.navSize : localStorage.getItem(FULL_KEY) === "wide" ? "wide" : "default",
      ...(inNotebook ? { navNotes: "same" as const } : {}),
    });
  }

  return (
    <div className={`app-shell flex ${inNotebook ? "in-notes" : ""} ${inLiveRound ? "no-nav" : ""}`}>
      {open && (
        <div className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm lg:hidden" onClick={() => setOpen(false)} aria-hidden />
      )}

      <Sidebar mobileOpen={open} isStrip={isStrip} sync={sync} onClose={() => setOpen(false)} onToggle={toggleStrip} />
      <TopBar sync={sync} />

      <div className="app-main flex min-w-0 flex-1 flex-col">
        {/* mobile top bar */}
        <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-white/10 bg-slate-950/70 px-4 py-2 backdrop-blur lg:hidden">
          <IconButton label="Open menu" variant="ghost" onClick={() => setOpen(true)}>
            <Menu size={20} />
          </IconButton>
          <Logo size={30} className="shrink-0" />
          <span className="text-sm font-semibold tracking-tight text-white">Interview Prep</span>
          <IconButton label="Search" variant="ghost" onClick={() => window.dispatchEvent(new Event("open-cmdk"))} className="ml-auto">
            <Search size={18} />
          </IconButton>
        </header>

        <main ref={main} className="min-w-0 flex-1">{children}</main>
      </div>
    </div>
  );
}
