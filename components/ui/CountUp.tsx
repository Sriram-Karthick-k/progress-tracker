"use client";

import { useEffect, useRef, useState } from "react";
import { currentMotion } from "@/lib/appearance/appearance";

const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);

/**
 * A number that counts up to its value. Accepts a number or text like "12/30": the first number in the text counts
 * (the done count), the rest stays as it is. When the value changes later it counts from where it was.
 * With Appearance > Motion on Off it just shows the value.
 */
export function CountUp({ value, duration = 900 }: { value: string | number; duration?: number }) {
  const text = String(value);
  const parts = text.split(/(\d+)/); // digits land at the odd indexes
  const first = parts.findIndex((p, i) => i % 2 === 1 && p !== "");
  const target = first >= 0 ? Number(parts[first]) : 0;

  const [shown, setShown] = useState(0);
  const from = useRef(0);

  useEffect(() => {
    if (first < 0) return;
    const motion = currentMotion();
    if (motion === "off") {
      from.current = target;
      setShown(target);
      return;
    }
    const start = from.current;
    const total = motion === "calm" ? Math.min(duration, 350) : duration;
    const t0 = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - t0) / total);
      const v = Math.round(start + (target - start) * easeOut(t));
      from.current = v;
      setShown(v);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, first, duration]);

  if (first < 0) return <>{text}</>;
  const out = parts.map((p, i) => (i === first ? String(shown) : p)).join("");
  // the final text for screen readers and for copying; the digits tick visually
  return (
    <span aria-label={text}>
      <span aria-hidden>{out}</span>
    </span>
  );
}
