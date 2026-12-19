"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { Monitor, Check, Palette } from "lucide-react";
import { useTheme, THEME_MODE, type ThemeName, type ThemePref } from "@/components/ThemeProvider";

// Swatch = each theme's background + accent, duplicated here on purpose
// (globals.css owns the real tokens) — a picker has to preview every option
// before it's applied. Typed as Record<ThemeName,…> so a new theme without a
// swatch is a compile error.
export const THEMES: Record<ThemeName, { label: string; bg: string; accent: string }> = {
  dark: { label: "Midnight", bg: "#070a12", accent: "#a5b4fc" },
  noir: { label: "Pure Black", bg: "#000000", accent: "#ffffff" },
  dracula: { label: "Dracula", bg: "#282a36", accent: "#bd93f9" },
  nord: { label: "Nord", bg: "#2e3440", accent: "#88c0d0" },
  solarized: { label: "Solarized", bg: "#002b36", accent: "#268bd2" },
  "tokyo-night": { label: "Tokyo Night", bg: "#1a1b26", accent: "#7aa2f7" },
  "catppuccin-mocha": { label: "Catppuccin", bg: "#1e1e2e", accent: "#cba6f7" },
  gruvbox: { label: "Gruvbox", bg: "#282828", accent: "#fabd2f" },
  "one-dark": { label: "One Dark", bg: "#282c34", accent: "#61afef" },
  "rose-pine": { label: "Rosé Pine", bg: "#191724", accent: "#c4a7e7" },
  monokai: { label: "Monokai", bg: "#272822", accent: "#66d9ef" },
  light: { label: "Daylight", bg: "#f7f9fc", accent: "#4338ca" },
  sepia: { label: "Sepia", bg: "#faf4e6", accent: "#b08968" },
  "catppuccin-latte": { label: "Latte", bg: "#eff1f5", accent: "#8839ef" },
  "solarized-light": { label: "Solarized Light", bg: "#fdf6e3", accent: "#268bd2" },
  "rose-pine-dawn": { label: "Rosé Dawn", bg: "#faf4ed", accent: "#907aa9" },
};

const names = Object.keys(THEMES) as ThemeName[];
const GROUPS = [
  { title: "Dark", items: names.filter((n) => THEME_MODE[n] === "dark") },
  { title: "Light", items: names.filter((n) => THEME_MODE[n] === "light") },
];

function Swatch({ name, size = 14 }: { name: ThemeName; size?: number }) {
  const t = THEMES[name];
  return (
    <span
      aria-hidden
      className="shrink-0 rounded-full border border-white/20"
      style={{ width: size, height: size, background: `linear-gradient(135deg, ${t.bg} 52%, ${t.accent} 52%)` }}
    />
  );
}

/** `iconOnly`: just the theme swatch as a small button (the sidebar footer); the list opens upward from it. */
export function ThemeToggle({ iconOnly = false }: { iconOnly?: boolean }) {
  const { pref, setPref } = useTheme();
  const box = useRef<HTMLDetailsElement>(null);

  // a <details> only closes on its own button: close it on a click or tap outside, and on Escape
  useEffect(() => {
    const down = (e: PointerEvent) => {
      const d = box.current;
      if (d?.open && !d.contains(e.target as Node)) d.open = false;
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape" && box.current?.open) box.current.open = false;
    };
    document.addEventListener("pointerdown", down);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", down);
      document.removeEventListener("keydown", key);
    };
  }, []);

  function choose(e: React.MouseEvent, value: ThemePref) {
    setPref(value);
    e.currentTarget.closest("details")?.removeAttribute("open");
  }

  const item = (value: ThemePref, label: string, icon: React.ReactNode) => {
    const on = pref === value;
    return (
      <button
        key={value}
        onClick={(e) => choose(e, value)}
        aria-pressed={on}
        className={`flex items-center gap-2 rounded-lg px-2 py-1 text-left text-xs transition ${
          on ? "bg-white/10 text-white" : "text-slate-300 hover:bg-white/5 hover:text-white"
        }`}
      >
        {icon}
        <span className="truncate">{label}</span>
        {on && <Check size={12} className="ml-auto shrink-0" />}
      </button>
    );
  };

  return (
    <details ref={box} className="group relative">
      {iconOnly ? (
        <summary
          title={`Theme: ${pref === "system" ? "System" : THEMES[pref].label}`}
          aria-label="Change theme"
          className="grid h-8 w-8 cursor-pointer list-none place-items-center rounded-lg text-slate-400 transition hover:bg-white/[0.06] hover:text-white group-open:bg-white/[0.06] group-open:text-white"
        >
          {pref === "system" ? <Monitor size={15} /> : <Swatch name={pref} size={16} />}
        </summary>
      ) : (
        <summary className="flex cursor-pointer list-none items-center justify-between rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-xs font-medium text-slate-300 transition hover:border-white/20 hover:text-white">
          <span className="flex items-center gap-2">
            {pref === "system" ? <Monitor size={14} /> : <Swatch name={pref} />}
            {pref === "system" ? "System" : THEMES[pref].label}
          </span>
          <span className="text-slate-500 transition group-open:rotate-180">▾</span>
        </summary>
      )}
      <div className={`absolute bottom-full z-20 mb-1.5 max-h-[70vh] overflow-y-auto ${iconOnly ? "right-0 w-48" : "left-0 w-full"} rounded-xl border border-white/10 bg-slate-950 p-1.5 shadow-card`}>
        <Link
          href="/appearance"
          onClick={(e) => e.currentTarget.closest("details")?.removeAttribute("open")}
          className="flex items-center gap-2 rounded-lg border border-white/10 px-2 py-1.5 text-xs font-medium text-slate-200 transition hover:border-white/25 hover:text-white"
        >
          <Palette size={13} className="shrink-0 text-indigo-300" />
          <span className="truncate">Accent, sizes, motion…</span>
        </Link>
        <div className="mt-1.5">{item("system", "System (auto)", <Monitor size={13} className="shrink-0" />)}</div>
        {GROUPS.map((g) => (
          <div key={g.title} className="mt-1.5">
            <div className="px-2 pb-1 pt-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500">{g.title}</div>
            <div className="grid gap-0.5">
              {g.items.map((n) => item(n, THEMES[n].label, <Swatch name={n} />))}
            </div>
          </div>
        ))}
      </div>
    </details>
  );
}
