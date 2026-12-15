"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { MoreHorizontal } from "lucide-react";

export type MenuItem = { label: string; icon?: ReactNode; onClick: () => void; tone?: "danger"; disabled?: boolean };

/**
 * A "..." button that opens a small menu. The menu is drawn on the page body, so a card with overflow-hidden never
 * clips it, and it closes on a click outside, Escape, a scroll or a resize. Always visible (a hover-only button cannot be
 * found on a phone).
 */
export function ActionMenu({ items, label = "More actions", className = "" }: { items: MenuItem[]; label?: string; className?: string }) {
  const btn = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top?: number; bottom?: number; right: number } | null>(null);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const close = useCallback(() => setPos(null), []);
  useEffect(() => {
    if (!pos) return;
    const down = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!menu.current?.contains(t) && !btn.current?.contains(t)) close();
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("pointerdown", down);
    document.addEventListener("keydown", key);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", down);
      document.removeEventListener("keydown", key);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [pos, close]);

  function toggle() {
    if (pos) return close();
    const r = btn.current!.getBoundingClientRect();
    const right = Math.max(8, window.innerWidth - r.right);
    const height = items.length * 40 + 12;
    // open upwards when there is no room below (a button at the bottom of the screen)
    setPos(window.innerHeight - r.bottom < height + 16 && r.top > height ? { bottom: window.innerHeight - r.top + 6, right } : { top: r.bottom + 6, right });
  }

  return (
    <>
      <button
        ref={btn}
        onClick={toggle}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={!!pos}
        className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-transparent text-slate-400 transition hover:border-white/10 hover:bg-white/[0.05] hover:text-white aria-expanded:border-white/10 aria-expanded:bg-white/[0.05] aria-expanded:text-white ${className}`}
      >
        <MoreHorizontal size={18} />
      </button>
      {mounted &&
        pos &&
        createPortal(
          <div
            ref={menu}
            role="menu"
            style={{ top: pos.top, bottom: pos.bottom, right: pos.right }}
            className="fixed z-50 min-w-[12.5rem] overflow-hidden rounded-xl border border-white/10 bg-slate-900 p-1 shadow-2xl"
          >
            {items.map((it) => (
              <button
                key={it.label}
                role="menuitem"
                disabled={it.disabled}
                onClick={() => {
                  close();
                  it.onClick();
                }}
                className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-medium transition disabled:opacity-50 ${
                  it.tone === "danger" ? "text-rose-400 hover:bg-rose-500/10" : "text-slate-200 hover:bg-white/[0.06]"
                }`}
              >
                {it.icon} {it.label}
              </button>
            ))}
          </div>,
          document.body
        )}
    </>
  );
}
