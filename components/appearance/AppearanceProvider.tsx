"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { MotionConfig } from "framer-motion";
import {
  APPEARANCE_KEY,
  DEFAULT_APPEARANCE,
  applyAppearance,
  deviceReducesMotion,
  effectiveMotion,
  parseAppearance,
  type Appearance,
} from "@/lib/appearance/appearance";

type Ctx = {
  appearance: Appearance;
  /** Change one or more settings: applied to the page at once and kept on this device. */
  update: (patch: Partial<Appearance>) => void;
  reset: () => void;
};
const AppearanceContext = createContext<Ctx | null>(null);

function save(a: Appearance) {
  try {
    localStorage.setItem(APPEARANCE_KEY, JSON.stringify(a));
  } catch {
    /* storage full or blocked: the choice still applies until the page is closed */
  }
}

export function AppearanceProvider({ children }: { children: React.ReactNode }) {
  const [appearance, setAppearance] = useState<Appearance>(DEFAULT_APPEARANCE);
  const [reduces, setReduces] = useState(false);
  const [loaded, setLoaded] = useState(false);

  // hydrate from storage (the no-flash script already put the attributes on <html>)
  useEffect(() => {
    const a = parseAppearance(localStorage.getItem(APPEARANCE_KEY));
    setAppearance(a);
    setReduces(deviceReducesMotion());
    setLoaded(true);
  }, []);

  // the device's "reduce motion" switch can change while the app is open
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const on = () => setReduces(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);

  // not before the saved settings are read: the defaults would undo what the no-flash script put on the page, for a moment
  useEffect(() => {
    if (!loaded) return;
    applyAppearance(appearance, document.documentElement as unknown as { dataset: Record<string, string | undefined> }, reduces);
  }, [appearance, reduces, loaded]);

  const update = useCallback((patch: Partial<Appearance>) => {
    setAppearance((prev) => {
      const next = { ...prev, ...patch };
      save(next);
      return next;
    });
  }, []);

  const reset = useCallback(() => {
    save(DEFAULT_APPEARANCE);
    setAppearance(DEFAULT_APPEARANCE);
  }, []);

  const value = useMemo(() => ({ appearance, update, reset }), [appearance, update, reset]);
  const motion = effectiveMotion(appearance.motion, reduces);

  // framer-motion (the sliding sidebar highlight, the interview orb) follows the same setting as the CSS
  return (
    <AppearanceContext.Provider value={value}>
      <MotionConfig reducedMotion={motion === "full" ? "never" : "always"}>{children}</MotionConfig>
    </AppearanceContext.Provider>
  );
}

export function useAppearance(): Ctx {
  const ctx = useContext(AppearanceContext);
  if (!ctx) throw new Error("useAppearance must be used within <AppearanceProvider>");
  return ctx;
}
