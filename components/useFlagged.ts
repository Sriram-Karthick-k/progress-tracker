"use client";

import { useMemo } from "react";
import { useProgress } from "@/components/ProgressProvider";
import { allTrackedIds, resolveItem, StudyItem } from "@/lib/study";
import { noteHref, noteProgressId } from "@/lib/noteBookmark";
import type { NoteListing } from "@/lib/notes";

export type FlaggedItem = StudyItem & { touched: number };

/** Everything flagged for revisit — problems, topics and Notebook notes — for Bookmarks and the Dashboard. */
export function useFlagged(notes: NoteListing[]): FlaggedItem[] {
  const { get, map } = useProgress();

  return useMemo(() => {
    const out: FlaggedItem[] = [];
    for (const id of allTrackedIds()) {
      const p = get(id);
      if (!p.revisit) continue;
      const item = resolveItem(id);
      if (item) out.push({ ...item, touched: p.touched ?? 0 });
    }
    for (const n of notes) {
      const id = noteProgressId(n.slug);
      const p = get(id);
      if (p.revisit) out.push({ id, kind: "NOTE", title: n.title, sub: n.folder, href: noteHref(n.slug), touched: p.touched ?? 0 });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [get, map, notes]);
}
