"use client";

import { useEffect, useState } from "react";
import { currentMotion, type MotionId } from "@/lib/appearance/appearance";

/**
 * The motion level in force (Appearance > Motion, softened by the device's "reduce motion"), kept up to date: it follows
 * the data-motion attribute on <html>, so a change on the Appearance page reaches components already on screen.
 * Starts as "full" so the server render and the first client render agree; the real value lands right after mount.
 */
export function useMotionLevel(): MotionId {
  const [level, setLevel] = useState<MotionId>("full");
  useEffect(() => {
    const read = () => setLevel(currentMotion());
    read();
    const watch = new MutationObserver(read);
    watch.observe(document.documentElement, { attributes: true, attributeFilter: ["data-motion"] });
    return () => watch.disconnect();
  }, []);
  return level;
}
