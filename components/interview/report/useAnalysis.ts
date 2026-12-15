"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type AnalysisInfo = { status: "idle" | "running" | "done" | "failed"; step: "delivery" | "affect" | "rubric" | "report" | null; error: string | null };
const IDLE: AnalysisInfo = { status: "idle", step: null, error: null };

/**
 * Follows the analysis job of an interview. While `active`, it asks every 1.5 s. `start` begins a job (a round number,
 * null for every round, or nothing for what is still waiting) and returns the reason it was refused, or null.
 */
export function useAnalysis(n: number, active: boolean, onFinished?: (info: AnalysisInfo) => void) {
  const [info, setInfo] = useState<AnalysisInfo>(IDLE);
  const finished = useRef(onFinished);
  finished.current = onFinished;
  const [watching, setWatching] = useState(active);
  useEffect(() => setWatching(active), [active]);

  useEffect(() => {
    if (!watching) return;
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    let wasRunning = false;
    const tick = async () => {
      try {
        const res = await fetch(`/api/interview/${n}/analyze`, { cache: "no-store" });
        if (res.ok && !stop) {
          const j = (await res.json()) as AnalysisInfo;
          setInfo(j);
          if (j.status === "running") wasRunning = true;
          else if (wasRunning || j.status === "done" || j.status === "failed") {
            finished.current?.(j);
            return; // the job is over: stop asking
          }
        }
      } catch {
        // the server is busy or restarting: ask again
      }
      if (!stop) timer = setTimeout(tick, 1500);
    };
    void tick();
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [n, watching]);

  const start = useCallback(
    async (round?: number | null): Promise<string | null> => {
      try {
        const res = await fetch(`/api/interview/${n}/analyze`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(round === undefined ? {} : { round }) });
        if (!res.ok) return ((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? "The analysis could not be started.";
        setInfo({ status: "running", step: null, error: null });
        setWatching(false);
        setTimeout(() => setWatching(true), 0); // restart the watcher
        return null;
      } catch {
        return "The analysis could not be started.";
      }
    },
    [n],
  );

  return { info, start, running: info.status === "running" };
}
