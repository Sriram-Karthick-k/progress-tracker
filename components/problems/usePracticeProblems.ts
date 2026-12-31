"use client";

import { useEffect, useState } from "react";
import type { ProblemDef } from "@/lib/problems/seed-data";

// The Problems list = the built-in problems + the DSA practice problems that are not in it yet, plus
// which practice sessions each problem belongs to. Both come from the practice notes via /api/practice,
// so a new session shows up here without a rebuild.
type Data = { extras: ProblemDef[]; membership: Record<number, number[]>; blind: number[] };

const EMPTY: Data = { extras: [], membership: {}, blind: [] };
let cache: Data | null = null;

export function usePracticeProblems(): Data {
  const [data, setData] = useState<Data>(cache ?? EMPTY);
  useEffect(() => {
    let alive = true;
    fetch("/api/practice", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : EMPTY))
      .then((d) => {
        cache = { extras: d.extras ?? [], membership: d.membership ?? {}, blind: d.blind ?? [] };
        if (alive) setData(cache);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  return data;
}
