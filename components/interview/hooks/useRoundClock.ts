"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * The round's countdown. It runs only while `running` is true (the loop is live and not paused), so time spent on a pause
 * or in the lobby is never counted. `elapsedMs()` is exact at any moment (the room stamps turns with it); the state
 * `elapsedSec` only changes twice a second, for display.
 */
export function useRoundClock(opts: { timeBoxMin: number; startSec: number; running: boolean; onFiveMinutes?: () => void; onZero?: () => void }) {
  const base = useRef(opts.startSec * 1000);
  const since = useRef<number | null>(null);
  const [elapsedSec, setElapsedSec] = useState(Math.floor(opts.startSec));
  const fired = useRef({ five: false, zero: false });
  const cb = useRef({ five: opts.onFiveMinutes, zero: opts.onZero });
  cb.current = { five: opts.onFiveMinutes, zero: opts.onZero };
  const limitMs = opts.timeBoxMin * 60_000;

  const elapsedMs = useCallback(() => base.current + (since.current === null ? 0 : performance.now() - since.current), []);

  useEffect(() => {
    if (opts.running && since.current === null) since.current = performance.now();
    if (!opts.running && since.current !== null) {
      base.current += performance.now() - since.current;
      since.current = null;
    }
  }, [opts.running]);

  useEffect(() => {
    if (!opts.running) return;
    const id = window.setInterval(() => {
      const ms = elapsedMs();
      setElapsedSec(Math.floor(ms / 1000));
      if (!fired.current.five && limitMs - ms <= 300_000 && limitMs > 300_000) {
        fired.current.five = true;
        cb.current.five?.();
      }
      if (!fired.current.zero && ms >= limitMs) {
        fired.current.zero = true;
        cb.current.zero?.();
      }
    }, 500);
    return () => window.clearInterval(id);
  }, [opts.running, elapsedMs, limitMs]);

  return { elapsedMs, elapsedSec, leftSec: Math.max(0, Math.ceil(limitMs / 1000) - elapsedSec), over: elapsedSec * 1000 >= limitMs };
}
