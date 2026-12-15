"use client";

// The app's colours as the workspaces' libraries want them (plain rgb strings), read from the theme variables of the
// page, so every one of the sixteen themes is followed. `useThemeKey` changes when the theme does.

import { useEffect, useState } from "react";

/** "rgb(r, g, b)" for a theme variable such as "slate-200"; the fallback when the page has no such variable. */
export function themeColor(name: string, fallback: string): string {
  if (typeof document === "undefined") return fallback;
  const raw = getComputedStyle(document.documentElement).getPropertyValue(`--c-${name}`).trim();
  const parts = raw.split(/\s+/).map(Number);
  return parts.length === 3 && parts.every(Number.isFinite) ? `rgb(${parts.join(", ")})` : fallback;
}

/** The name of the theme in use ("dark", "nord", …), updated when the person changes it. */
export function useThemeKey(): string {
  const [key, setKey] = useState("dark");
  useEffect(() => {
    const el = document.documentElement;
    const read = () => setKey(el.dataset.theme ?? "dark");
    read();
    const watch = new MutationObserver(read);
    watch.observe(el, { attributes: true, attributeFilter: ["data-theme"] });
    return () => watch.disconnect();
  }, []);
  return key;
}
