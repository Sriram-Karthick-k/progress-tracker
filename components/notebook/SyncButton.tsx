"use client";

import { useEffect, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import { NOTES_EDITABLE } from "./editable";
import { IconButton, toast } from "@/components/ui";

// git add -A && commit (dated) && push, via /api/sync (local/editable builds only).

export function timeAgo(ts: number | null | undefined): string {
  if (ts === undefined) return "…";
  if (ts === null) return "never";
  const diff = Date.now() - ts;
  if (diff < 60_000) return "just now";
  const mins = Math.floor(diff / 60_000);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

/**
 * Sync state for the sidebar: when the notes were last synced, whether a sync is running, and the
 * last result message (shown for a few seconds). Reacts to the "prep-sync" event, which both the
 * button and the daily auto-sync (components/notebook/AutoSync.tsx) fire.
 */
export function useNotesSync() {
  const [lastSyncTs, setLastSyncTs] = useState<number | null | undefined>(undefined); // undefined = not fetched yet
  const [syncing, setSyncing] = useState(false);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  const [, forceTick] = useState(0); // re-render every minute so "X ago" stays fresh
  const clear = useRef<ReturnType<typeof setTimeout>>();

  const flash = (text: string, bad: boolean) => {
    setMessage(text);
    setFailed(bad);
    clearTimeout(clear.current);
    clear.current = setTimeout(() => setMessage(""), 6000);
  };

  useEffect(() => {
    if (!NOTES_EDITABLE) return;
    function refresh() {
      fetch("/api/sync", { cache: "no-store" })
        .then((r) => r.json())
        .then((j) => setLastSyncTs(j.disabled ? undefined : j.lastSyncTs))
        .catch(() => {});
    }
    function onSync(e: Event) {
      const d = (e as CustomEvent).detail as { message?: string; auto?: boolean } | undefined;
      if (d?.auto && d.message) flash(d.message, false);
      refresh();
    }
    refresh(); // initial
    window.addEventListener("prep-sync", onSync); // after manual OR auto sync
    const tick = setInterval(() => forceTick((n) => n + 1), 60_000);
    return () => {
      window.removeEventListener("prep-sync", onSync);
      clearInterval(tick);
      clearTimeout(clear.current);
    };
  }, []);

  async function sync() {
    setSyncing(true);
    setMessage("");
    try {
      const res = await fetch("/api/sync", { method: "POST" });
      const j = await res.json();
      flash(j.message || j.error || "Done", !!j.error);
      if (j.error) toast.error("Notes were not synced", { description: j.error });
      else toast.success(j.message || "Notes synced");
      window.dispatchEvent(new CustomEvent("prep-sync", { detail: { message: j.message, auto: false } }));
    } catch (e) {
      flash((e as Error).message, true);
      toast.error("Notes were not synced", { description: (e as Error).message });
    } finally {
      setSyncing(false);
    }
  }

  return { lastSyncTs, syncing, message, failed, sync };
}

/** Icon-only sync button (the label and result sit next to it in the sidebar footer). */
export function SyncButton({ syncing, onClick }: { syncing: boolean; onClick: () => void }) {
  return (
    <IconButton label="Sync notes now" size="sm" onClick={onClick} disabled={syncing} className="shrink-0">
      <RefreshCw size={14} className={syncing ? "animate-spin" : ""} />
    </IconButton>
  );
}
