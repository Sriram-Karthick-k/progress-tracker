"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Link2, RefreshCw, TriangleAlert } from "lucide-react";
import { useProgress } from "@/components/progress/ProgressProvider";
import { SolvedImport } from "@/components/problems/SolvedImport";
import { applySolvedLedger } from "@/components/problems/solvedTracker";
import { getLeetCode, setLeetCode, type LeetCodeLink } from "@/lib/progress/progress";
import { PROBLEMS } from "@/lib/problems/seed-data";

// LeetCode sync: marks the problems you solved on LeetCode as Done, so there is no manual check-in.
//
//  - <LeetCodeSync /> runs in the background on every page (mounted once in app/layout.tsx): when the
//    app opens, every 5 minutes while the tab is visible, when you return to the tab, and on "Sync now".
//  - <LeetCodeStatus /> is the small line on the Problems page: connect an account, see the last
//    sync, press "Sync now".
//
// The server reads your PUBLIC profile (app/api/leetcode/route.ts), so there is no login and no
// cookie; it only sees your latest ~20 accepted submissions, which is enough to keep up day by day.
// The solved ledger (the list you import, lib/problems/leetcodeSolved.ts) is handed to the tracker here too: when the app opens, after every
// sync and after an import, every problem it lists that is still To do or Attempted is marked Done, once, quietly (no Activity Log
// entry, no heatmap count: nobody knows the day). A status you change by hand afterwards is never put back.
// Rules: a problem is only ever moved TO Done, and only if the accepted submission is newer than
// your last change to that problem, so a status you set by hand afterwards is respected. The change
// is dated to the submission (not to today), so your streak and activity log stay honest.

type Solved = { all: number; easy: number; medium: number; hard: number };
type SyncResult = { at: number; username: string; ok: boolean; error?: string; added: number; unmatched: number; solved?: Solved };

// tiny shared store so the status line can show what the background runner did
let state: { last: SyncResult | null; busy: boolean } = { last: null, busy: false };
const subs = new Set<() => void>();
const set = (patch: Partial<typeof state>) => {
  state = { ...state, ...patch };
  subs.forEach((f) => f());
};
const subscribe = (f: () => void) => {
  subs.add(f);
  return () => subs.delete(f);
};

export const syncLeetCodeNow = () => window.dispatchEvent(new Event("leetcode-sync-now"));

const EVERY_MS = 5 * 60_000;
const WHEN_BACK_MS = 2 * 60_000; // returning to the tab syncs if the last sync is older than this

export function LeetCodeSync() {
  const { ready, get, update, backfillDone } = useProgress();
  const refs = useRef({ get, update, backfillDone });
  refs.current = { get, update, backfillDone };

  useEffect(() => {
    if (!ready) return;
    let running = false;
    let lastRun = 0;

    const run = async () => {
      const link = getLeetCode();
      if (!link || running) return;
      running = true;
      lastRun = Date.now();
      set({ busy: true });
      const fail = (error: string) => set({ last: { at: Date.now(), username: link.username, ok: false, error, added: 0, unmatched: 0 } });
      try {
        const res = await fetch(`/api/leetcode?u=${encodeURIComponent(link.username)}`, { cache: "no-store" });
        const body = await res.json().catch(() => ({}));
        if (!res.ok || !body.ok) return fail(body.error || `LeetCode sync failed (HTTP ${res.status}).`);
        let added = 0;
        for (const a of body.accepted as { id: string; ts: number }[]) {
          const cur = refs.current.get(a.id);
          if (cur.status !== "DONE" && a.ts > (cur.touched ?? 0)) {
            refs.current.update(a.id, { status: "DONE" }, a.ts);
            added++;
          }
        }
        setLeetCode({ ...link, lastSync: Date.now(), lastAdded: added });
        applySolvedLedger(refs.current.backfillDone); // the sync has just added what it saw to the ledger
        set({ last: { at: Date.now(), username: link.username, ok: true, added, unmatched: body.unmatched ?? 0, solved: body.solved } });
      } catch {
        fail("Could not reach the app server.");
      } finally {
        running = false;
        set({ busy: false });
      }
    };

    run();
    applySolvedLedger(refs.current.backfillDone); // also without an account: the list you imported is the ledger
    const timer = window.setInterval(() => document.visibilityState === "visible" && run(), EVERY_MS);
    const back = () => document.visibilityState === "visible" && Date.now() - lastRun > WHEN_BACK_MS && run();
    document.addEventListener("visibilitychange", back);
    window.addEventListener("leetcode-sync-now", run);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", back);
      window.removeEventListener("leetcode-sync-now", run);
    };
  }, [ready]);

  return null;
}

function ago(ms: number): string {
  const s = Math.max(0, Math.round((Date.now() - ms) / 1000));
  if (s < 45) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
}

export function LeetCodeStatus() {
  const { ready, get } = useProgress();
  const { last, busy } = useSyncExternalStore(subscribe, () => state, () => state);
  const [link, setLink] = useState<LeetCodeLink | null>(null);
  const [editing, setEditing] = useState(false);
  const [importing, setImporting] = useState(false); // the Import panel (everything you have solved, read once in your own browser)
  const [name, setName] = useState("user6175a"); // suggested for the first connect; "Change" fills in the current one
  const [, tick] = useState(0);

  useEffect(() => {
    const read = () => setLink(getLeetCode());
    read();
    window.addEventListener("prep-leetcode", read);
    window.addEventListener("prep-activity", read); // the store has just hydrated
    const t = window.setInterval(() => tick((n) => n + 1), 30_000); // keeps "3 min ago" honest
    return () => {
      window.removeEventListener("prep-leetcode", read);
      window.removeEventListener("prep-activity", read);
      window.clearInterval(t);
    };
  }, [ready]);

  if (!ready) return null;

  const valid = /^[A-Za-z0-9_-]{1,40}$/.test(name.trim());
  const save = () => {
    if (!valid) return;
    setLeetCode({ username: name.trim(), lastSync: 0, lastAdded: 0 });
    setEditing(false);
    syncLeetCodeNow();
  };
  const doneHere = PROBLEMS.filter((p) => get(p.id).status === "DONE").length;
  const box = "flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5 text-xs text-slate-300";
  const btn = "rounded-lg border border-white/10 px-2.5 py-1 text-xs text-slate-300 transition hover:border-indigo-400/50 hover:text-white";

  const withImport = (inner: React.ReactNode) => (
    <div className="mb-5 space-y-2">
      {inner}
      {importing && <SolvedImport onClose={() => setImporting(false)} />}
    </div>
  );
  const importBtn = (
    <button onClick={() => setImporting((v) => !v)} aria-expanded={importing} className={btn} title="Read everything you have solved on LeetCode, so practice sessions never pick it again">
      Import solved
    </button>
  );

  if (!link || editing) {
    return withImport(
      <div className={box}>
        <Link2 size={14} className="text-slate-500" />
        <span>{link ? "LeetCode username:" : "Connect LeetCode to mark solved problems Done automatically (your profile must be public)."}</span>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && save()}
          placeholder="your LeetCode username"
          aria-label="LeetCode username"
          className="w-48 rounded-lg border border-white/10 bg-slate-950 px-2.5 py-1 text-xs text-slate-100 outline-none focus:border-indigo-400/60"
        />
        <button onClick={save} disabled={!valid} className={`${btn} disabled:opacity-40`}>
          {link ? "Save" : "Connect"}
        </button>
        {link && (
          <>
            <button onClick={() => setEditing(false)} className={btn}>
              Cancel
            </button>
            <button
              onClick={() => {
                setLeetCode(null);
                setEditing(false);
              }}
              className={`${btn} text-rose-300`}
            >
              Disconnect
            </button>
          </>
        )}
        <span className="ml-auto">{importBtn}</span>
      </div>
    );
  }

  const mine = last && last.username === link.username ? last : null;
  return withImport(
    <div className={box} data-testid="leetcode-status">
      <Link2 size={14} className="text-emerald-400" />
      <a href={`https://leetcode.com/u/${link.username}/`} target="_blank" rel="noopener noreferrer" className="font-medium text-slate-100 hover:underline">
        LeetCode · {link.username}
      </a>
      {busy ? (
        <span className="text-slate-400">syncing…</span>
      ) : mine && !mine.ok ? (
        <span className="inline-flex items-center gap-1 text-amber-300">
          <TriangleAlert size={13} /> {mine.error}
        </span>
      ) : (
        <span className="text-slate-400">
          synced {link.lastSync ? ago(link.lastSync) : "never"}
          {mine?.ok && mine.added > 0 ? ` · ${mine.added} marked Done` : ""}
        </span>
      )}
      {mine?.ok && mine.solved && (
        <span className="text-slate-500">
          LeetCode shows {mine.solved.all} solved ({mine.solved.easy} easy · {mine.solved.medium} medium · {mine.solved.hard} hard); {doneHere} are Done here
        </span>
      )}
      <span className="ml-auto flex gap-2">
        <button onClick={syncLeetCodeNow} disabled={busy} className={`${btn} inline-flex items-center gap-1.5 disabled:opacity-50`}>
          <RefreshCw size={12} className={busy ? "animate-spin" : ""} /> Sync now
        </button>
        {importBtn}
        <button
          onClick={() => {
            setName(link.username);
            setEditing(true);
          }}
          className={btn}
        >
          Change
        </button>
      </span>
    </div>
  );
}
