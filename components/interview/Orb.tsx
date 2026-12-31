"use client";

import { useEffect } from "react";
import { motion, useMotionValue, useReducedMotion, useSpring, useTransform } from "framer-motion";
import type { LiveMode } from "@/lib/interview/interviewLive";
import { useMotionLevel } from "@/components/appearance/useMotionLevel";

const LABEL: Record<LiveMode, string> = { idle: "Ready", listening: "Listening", thinking: "Thinking", speaking: "Speaking" };

const GLOW: Record<LiveMode, string> = {
  idle: "from-slate-500/30 to-slate-400/10",
  listening: "from-emerald-400/50 to-sky-400/20",
  thinking: "from-violet-400/50 to-indigo-400/20",
  speaking: "from-indigo-400/60 to-violet-400/25",
};
const CORE: Record<LiveMode, string> = {
  idle: "from-slate-400 to-slate-600",
  listening: "from-emerald-400 to-sky-500",
  thinking: "from-violet-400 to-indigo-500",
  speaking: "from-indigo-400 to-violet-500",
};

/**
 * The interviewer's orb: breathing when idle, following my voice while it listens, pulsing while Claude works, following
 * its own voice while it speaks. `level` is read every frame (0 to 1), so a changing loudness never re-renders React.
 * The state is also written out, for screen readers and for anyone who has turned animation off.
 */
export function Orb({ mode, level, size = 148, label }: { mode: LiveMode; level: () => number; size?: number; /** Words under the orb; defaults to the mode. */ label?: string }) {
  // still when the device asks for less motion, or when Appearance > Motion is Off (Calm keeps the orb: it shows who is talking)
  const deviceReduces = useReducedMotion();
  const motionLevel = useMotionLevel();
  const reduced = deviceReduces || motionLevel === "off";
  const raw = useMotionValue(0);
  const smooth = useSpring(raw, { stiffness: 260, damping: 22 });
  const scale = useTransform(smooth, [0, 1], [1, 1.28]);
  const halo = useTransform(smooth, [0, 1], [1, 1.7]);

  useEffect(() => {
    if (reduced || (mode !== "listening" && mode !== "speaking")) {
      raw.set(0);
      return;
    }
    let frame = 0;
    const tick = () => {
      raw.set(level());
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [mode, level, raw, reduced]);

  const idle = !reduced && (mode === "idle" || mode === "thinking");
  return (
    <div className="flex flex-col items-center gap-3">
      <div role="img" aria-label={`Interviewer is ${LABEL[mode].toLowerCase()}`} className="relative grid place-items-center" style={{ width: size, height: size }}>
        <motion.span aria-hidden className={`absolute inset-0 rounded-full bg-gradient-to-br blur-xl ${GLOW[mode]}`} style={{ scale: halo }} />
        {mode === "thinking" && !reduced && (
          <motion.span
            aria-hidden
            className="absolute inset-1 rounded-full border-2 border-transparent border-t-violet-300/80"
            animate={{ rotate: 360 }}
            transition={{ duration: 1.4, repeat: Infinity, ease: "linear" }}
          />
        )}
        <motion.span
          aria-hidden
          className={`relative rounded-full bg-gradient-to-br shadow-card transition-colors duration-500 ${CORE[mode]}`}
          style={{ width: size * 0.62, height: size * 0.62, scale: idle ? undefined : scale }}
          animate={idle ? { scale: mode === "thinking" ? [1, 1.07, 1] : [1, 1.04, 1] } : undefined}
          transition={idle ? { duration: mode === "thinking" ? 1.2 : 4, repeat: Infinity, ease: "easeInOut" } : undefined}
        />
      </div>
      <span aria-live="polite" className="text-xs font-semibold uppercase tracking-wider text-slate-400">
        {label ?? LABEL[mode]}
      </span>
    </div>
  );
}
