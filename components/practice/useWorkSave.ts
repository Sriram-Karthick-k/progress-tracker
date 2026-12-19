"use client";

import { useCallback, useEffect, useRef, useState } from "react";

// Keeps the notes (and, for an HLD task, the whiteboard) of the open design task in data/practice/answers-<n>.json a
// moment after you stop changing them (PUT /api/practice/answers). The browser keeps nothing. `flush` saves at once: the
// page calls it before it asks Claude, when you leave a task, and when the tab closes.

const SETTLE_MS = 700;
/** A request that may outlive the page (keepalive) is capped at 64 KB by the browser; a bigger whiteboard is sent the ordinary way. */
const KEEPALIVE_MAX = 60_000;

export function useWorkSave(session: number) {
  const pending = useRef<{ q: string; text: string; scene?: string } | null>(null);
  const timer = useRef<number | null>(null);
  const [error, setError] = useState("");

  const flush = useCallback(
    async (leaving = false) => {
      if (timer.current !== null) window.clearTimeout(timer.current);
      timer.current = null;
      const p = pending.current;
      if (!p) return;
      pending.current = null;
      const body = JSON.stringify({ session, q: p.q, text: p.text, ...(p.scene !== undefined ? { scene: p.scene } : {}) });
      try {
        const r = await fetch("/api/practice/answers", { method: "PUT", keepalive: leaving && body.length < KEEPALIVE_MAX, headers: { "Content-Type": "application/json" }, body });
        setError(r.ok ? "" : ((await r.json().catch(() => ({}))).error as string) || "Could not save your work.");
      } catch {
        setError("Could not save your work: the app did not answer.");
      }
    },
    [session]
  );

  /** Notes changed (and the whiteboard too, when `scene` is given: a task whose board did not change leaves it as it is). */
  const set = useCallback(
    (q: string, text: string, scene?: string) => {
      const before = pending.current;
      if (before && before.q !== q) void flush(); // another task's text is saved first, never lost
      const same = pending.current && pending.current.q === q ? pending.current : null;
      pending.current = { q, text, scene: scene ?? same?.scene };
      if (timer.current !== null) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => void flush(), SETTLE_MS);
    },
    [flush]
  );

  useEffect(() => {
    const leave = () => void flush(true);
    window.addEventListener("pagehide", leave);
    return () => {
      window.removeEventListener("pagehide", leave);
      void flush(true);
    };
  }, [flush]);

  return { set, flush: () => flush(), error };
}
