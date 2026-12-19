"use client";

import { useEffect, useId, useState } from "react";

/** A progress ring with its label in the middle. It draws itself in on first show, then follows `pct`. */
export function Ring({ pct, size = 96, stroke = 9, children }: { pct: number; size?: number; stroke?: number; children?: React.ReactNode }) {
  const id = useId();
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  // start empty, fill on the next frame so the stroke animates (Appearance > Motion: Off makes it instant)
  const [drawn, setDrawn] = useState(false);
  useEffect(() => {
    const f = requestAnimationFrame(() => setDrawn(true));
    return () => cancelAnimationFrame(f);
  }, []);
  const shown = drawn ? Math.min(1, pct / 100) : 0;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <defs>
          {/* the app's accent into green, so the ring follows the chosen accent and theme */}
          <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" style={{ stopColor: "rgb(var(--c-indigo-400))" }} />
            <stop offset="100%" style={{ stopColor: "rgb(var(--c-emerald-400))" }} />
          </linearGradient>
        </defs>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="currentColor" strokeWidth={stroke} className="text-white/10" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={`url(#${id})`}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - shown)}
          className="transition-[stroke-dashoffset] duration-[900ms] ease-out"
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">{children}</div>
    </div>
  );
}
