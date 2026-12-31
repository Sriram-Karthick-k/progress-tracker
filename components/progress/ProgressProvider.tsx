"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { needsDone } from "@/lib/progress/trackerBackfill";
import {
  Progress,
  ProgressMap,
  DEFAULT_PROGRESS,
  loadAll,
  persist,
  recordActivity,
  recordEvent,
  type ActivityEvent,
} from "@/lib/progress/progress";

type Ctx = {
  ready: boolean;
  map: ProgressMap;
  get: (id: string) => Progress;
  /** `at` (epoch ms) backdates the change, e.g. to when a LeetCode submission was made. */
  update: (id: string, patch: Partial<Progress>, at?: number) => void;
  /**
   * Marks problems Done that LeetCode shows as solved on a day nobody knows (the solved list you import): quietly, with no
   * Activity Log entry and no heatmap count, so it cannot fake today's streak. Only a TODO or ATTEMPTED problem changes, and one
   * handed over before (`handedAt`: id -> time) only if nothing touched it since (lib/progress/trackerBackfill.ts).
   * Returns how many changed, or null (and does nothing) until the progress has loaded.
   */
  backfillDone: (ids: string[], handedAt?: Record<string, number>) => number | null;
  replaceAll: (map: ProgressMap) => void;
};

const ProgressContext = createContext<Ctx | null>(null);

export function ProgressProvider({ children }: { children: React.ReactNode }) {
  const [map, setMap] = useState<ProgressMap>({});
  const [ready, setReady] = useState(false);
  const mapRef = useRef<ProgressMap>({});
  mapRef.current = map;
  const readyRef = useRef(false);
  readyRef.current = ready;

  // Load once on mount (client only) — avoids hydration mismatch (server renders empty).
  useEffect(() => {
    let alive = true;
    loadAll().then((m) => {
      if (!alive) return;
      setMap(m);
      setReady(true);
    });
    return () => {
      alive = false;
    };
  }, []);

  const get = useCallback(
    (id: string): Progress => ({ ...DEFAULT_PROGRESS, ...(mapRef.current[id] || {}) }),
    []
  );

  const update = useCallback((id: string, patch: Partial<Progress>, at?: number) => {
    setMap((prev) => {
      const before: Progress = { ...DEFAULT_PROGRESS, ...(prev[id] || {}) };
      const stamped = { ...patch, touched: at ?? Date.now() };
      const merged: Progress = { ...before, ...stamped };
      const next = { ...prev, [id]: merged };
      persist(next, id, stamped);

      // Activity Log: record only real changes to the fields that matter —
      // status/confidence/revisit. (notes/attempts/touched are noise here.)
      const changes: ActivityEvent["changes"] = {};
      if (patch.status !== undefined && patch.status !== before.status) {
        changes.status = { from: before.status, to: patch.status };
      }
      if (patch.confidence !== undefined && patch.confidence !== before.confidence) {
        changes.confidence = { from: before.confidence, to: patch.confidence };
      }
      if (patch.revisit !== undefined && patch.revisit !== before.revisit) {
        changes.revisit = { from: before.revisit, to: patch.revisit };
      }
      if (Object.keys(changes).length) recordEvent(id, changes, at);

      return next;
    });
    recordActivity(at);
  }, []);

  const backfillDone = useCallback((ids: string[], handedAt: Record<string, number> = {}) => {
    if (!readyRef.current) return null; // before the saved progress is read, a write would replace it with an empty map
    const todo = [...new Set(ids)].filter((id) => needsDone(mapRef.current[id], handedAt[id]));
    if (!todo.length) return 0;
    setMap((prev) => {
      const next = { ...prev };
      for (const id of todo) if (needsDone(prev[id], handedAt[id])) next[id] = { ...(prev[id] || {}), status: "DONE" };
      persist(next, "*", {});
      return next;
    });
    return todo.length;
  }, []);

  const replaceAll = useCallback((incoming: ProgressMap) => {
    setMap(() => {
      persist(incoming, "*", {}); // mirror to storage
      return incoming;
    });
  }, []);

  return (
    <ProgressContext.Provider value={{ ready, map, get, update, backfillDone, replaceAll }}>
      {children}
    </ProgressContext.Provider>
  );
}

export function useProgress(): Ctx {
  const ctx = useContext(ProgressContext);
  if (!ctx) throw new Error("useProgress must be used within <ProgressProvider>");
  return ctx;
}
