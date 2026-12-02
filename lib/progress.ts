import { Status } from "./status";
import { TOPICS, PROBLEMS } from "./seed-data";

export type Progress = {
  status: Status;
  confidence: number;
  revisit: boolean;
  notes: string;
  attempts: number;
  /** Epoch ms of the last update — drives spaced repetition. */
  touched?: number;
};

export type ProgressMap = Record<string, Partial<Progress>>;
export type ActivityMap = Record<string, number>; // "YYYY-MM-DD" -> update count
export type StoredCustomCard = { id: string; front: string; back: string };

/** One row in the Activity Log: what changed on one item, and what it changed from/to. */
export type ActivityEvent = {
  id: string;
  ts: number; // epoch ms
  itemId: string; // the progress id that changed, e.g. "p-lc1"
  changes: {
    status?: { from: Status; to: Status };
    confidence?: { from: number; to: number };
    revisit?: { from: boolean; to: boolean };
  };
};

type Store = {
  progress: ProgressMap;
  activity: ActivityMap;
  goal: number | null;
  customCards: StoredCustomCard[];
  /** Path + query string of the page you were last on — for resume-on-open. */
  lastRoute: string | null;
  /** Scroll Y per exact route, captured only when you leave that route. */
  scroll: Record<string, number>;
  /** Chronological log of real changes (newest first), capped — see recordEvent. */
  events: ActivityEvent[];
  /** The LeetCode account to read solved problems from (see components/LeetCodeSync.tsx). */
  leetcode: LeetCodeLink | null;
};

export type LeetCodeLink = { username: string; lastSync: number; lastAdded: number };

export const DEFAULT_PROGRESS: Progress = {
  status: "TODO",
  confidence: 0,
  revisit: false,
  notes: "",
  attempts: 0,
};

// ---------------------------------------------------------------------------
// Storage: the FILESYSTEM, not localStorage. Everything lives in
// content/progress.json (written via /api/progress, exactly like notes are
// written via /api/notes) so it is versioned in git and synced across
// machines by the Sync button. This module keeps one in-memory copy, hydrated
// once per page load, and debounce-saves the whole store after every change.
// ---------------------------------------------------------------------------

const EMPTY: Store = { progress: {}, activity: {}, goal: null, customCards: [], lastRoute: null, scroll: {}, events: [], leetcode: null };
const MAX_EVENTS = 400; // caps content/progress.json growth; oldest events drop off

let store: Store = { ...EMPTY };
let hydrating: Promise<void> | null = null;
let saveTimer: ReturnType<typeof setTimeout> | null = null;
let dirty = false;
// True only once the real file has been read. Until then `store` is just an empty
// placeholder, and saving it would replace your progress with nothing. That is how
// content/progress.json got wiped when a first load failed (server still starting,
// dev compile, a failed request) and the placeholder was written back on tab hide.
let loaded = false;

function serialize(): string {
  return JSON.stringify(store);
}

async function saveNow(): Promise<void> {
  if (!loaded) return; // never write a store we could not read first
  dirty = false;
  try {
    await fetch("/api/progress", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: serialize(),
    });
  } catch {
    dirty = true; // keep it marked; the unload beacon is the safety net
  }
}

function scheduleSave() {
  dirty = true;
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => void saveNow(), 600);
}

/**
 * Flush pending changes when the tab is hidden/closed (beacon survives unload).
 * Also captures "where you left off" — the exact route + scroll position —
 * every time you leave a page (tab switch, close, or navigate away), with no
 * explicit action needed. RouteResume reads this on the next fresh load to
 * jump straight back, so nothing is ever lost between sessions.
 */
function flushOnHide() {
  if (!loaded) return;
  if (typeof window !== "undefined") {
    const route = window.location.pathname + window.location.search;
    if (store.lastRoute !== route || store.scroll[route] !== window.scrollY) {
      store.lastRoute = route;
      store.scroll = { ...store.scroll, [route]: window.scrollY };
      dirty = true;
    }
  }
  if (!dirty) return;
  if (saveTimer) clearTimeout(saveTimer);
  dirty = false;
  try {
    navigator.sendBeacon("/api/progress", new Blob([serialize()], { type: "application/json" }));
  } catch {
    /* best effort */
  }
}

/* ---- one-time migration of pre-fs localStorage data ---- */

const LEGACY_KEYS = {
  progress: "interviewPrepProgress.v1",
  activity: "interviewPrepActivity.v1",
  goal: "dailyGoal.v1",
  cards: "flashcards.custom.v1",
};

function readLegacy(): Partial<Store> | null {
  try {
    const progress = JSON.parse(localStorage.getItem(LEGACY_KEYS.progress) || "null");
    const activity = JSON.parse(localStorage.getItem(LEGACY_KEYS.activity) || "null");
    const goalRaw = Number(localStorage.getItem(LEGACY_KEYS.goal));
    const customCards = JSON.parse(localStorage.getItem(LEGACY_KEYS.cards) || "null");
    if (!progress && !activity && !goalRaw && !customCards) return null;
    return {
      progress: progress ?? {},
      activity: activity ?? {},
      goal: goalRaw > 0 ? goalRaw : null,
      customCards: Array.isArray(customCards) ? customCards : [],
    };
  } catch {
    return null;
  }
}

/** Merge legacy localStorage into the server store without losing either side. */
function mergeLegacy(server: Store, legacy: Partial<Store>): Store {
  const progress: ProgressMap = { ...server.progress };
  for (const [id, entry] of Object.entries(legacy.progress ?? {})) {
    const existing = progress[id];
    // per-item: newer `touched` wins; untouched server entries lose to legacy data
    if (!existing || (entry.touched ?? 0) > (existing.touched ?? 0)) progress[id] = entry;
  }
  const activity: ActivityMap = { ...server.activity };
  for (const [day, n] of Object.entries(legacy.activity ?? {})) {
    activity[day] = Math.max(activity[day] ?? 0, n);
  }
  const ids = new Set(server.customCards.map((c) => c.id));
  const customCards = [
    ...server.customCards,
    ...(legacy.customCards ?? []).filter((c) => !ids.has(c.id)),
  ];
  // lastRoute/scroll/events are new fields legacy data never had — always server's
  return {
    progress,
    activity,
    goal: server.goal ?? legacy.goal ?? null,
    customCards,
    lastRoute: server.lastRoute,
    scroll: server.scroll,
    events: server.events,
    leetcode: server.leetcode,
  };
}

function clearLegacy() {
  Object.values(LEGACY_KEYS).forEach((k) => {
    try {
      localStorage.removeItem(k);
    } catch {
      /* ignore */
    }
  });
}

/* ---- hydration ---- */

async function hydrate(): Promise<void> {
  if (typeof window === "undefined") return;
  if (hydrating) return hydrating;
  hydrating = (async () => {
    // A cold server (still starting, dev compile) can fail the first request, so
    // retry for ~15s. If the file still cannot be read we stay read-only
    // (`loaded` false): showing 0% is bad, overwriting your data with it is worse.
    let server: Store | null = null;
    for (let attempt = 0; attempt < 6 && !server; attempt++) {
      try {
        const res = await fetch("/api/progress", { cache: "no-store" });
        if (res.ok) server = { ...EMPTY, ...(await res.json()) };
      } catch {
        /* retry below */
      }
      if (!server && attempt < 5) await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
    }
    if (!server) {
      hydrating = null; // let the next loadAll() try again
      return;
    }
    loaded = true;
    // preserve a lastRoute/scroll write that landed on the placeholder store
    // during the fetch (e.g. an ultra-fast tab-hide right after opening) —
    // it's strictly newer than whatever was already on disk.
    if (store.lastRoute) {
      server.lastRoute = store.lastRoute;
      server.scroll = { ...server.scroll, ...store.scroll };
    }

    const legacy = readLegacy();
    if (legacy) {
      store = mergeLegacy(server, legacy);
      clearLegacy();
      scheduleSave(); // persist the migrated data to the file immediately
    } else {
      store = server;
    }
    window.addEventListener("pagehide", flushOnHide);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") flushOnHide();
    });
    // wake anything that mounted before hydration finished
    window.dispatchEvent(new Event("prep-activity"));
    window.dispatchEvent(new Event("prep-flashcards"));
  })();
  return hydrating;
}

/** Load the whole progress map (hydrates the file-backed store on first call). */
export async function loadAll(): Promise<ProgressMap> {
  await hydrate();
  return store.progress;
}

/** Persist a change — updates the in-memory store and debounce-saves the file. */
export function persist(map: ProgressMap, _id: string, _patch: Partial<Progress>) {
  store.progress = map;
  scheduleSave();
}

/* ---- activity log (heatmap + streak) ---- */

export function loadActivity(): ActivityMap {
  return store.activity;
}

/** `at` (epoch ms) backdates the entry, e.g. to the day a LeetCode submission was made. */
export function recordActivity(at?: number) {
  if (typeof window === "undefined") return;
  const key = new Date(at ?? Date.now()).toISOString().slice(0, 10);
  store.activity = { ...store.activity, [key]: (store.activity[key] ?? 0) + 1 };
  scheduleSave();
  window.dispatchEvent(new Event("prep-activity"));
}

/* ---- activity LOG (what actually changed, not just a per-day count) ---- */

export function loadEvents(): ActivityEvent[] {
  return store.events;
}

/** Append one entry to the activity log. `changes` must be non-empty. */
export function recordEvent(itemId: string, changes: ActivityEvent["changes"], at?: number) {
  if (typeof window === "undefined") return;
  if (Object.keys(changes).length === 0) return;
  const ts = at ?? Date.now();
  const ev: ActivityEvent = {
    id: `ev-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    ts,
    itemId,
    changes,
  };
  // newest first; a backdated entry goes to its place in time, not to the top
  store.events = (at ? [...store.events, ev].sort((a, b) => b.ts - a.ts) : [ev, ...store.events]).slice(0, MAX_EVENTS);
  scheduleSave();
  window.dispatchEvent(new Event("prep-activity"));
}

/* ---- LeetCode link ---- */

export function getLeetCode(): LeetCodeLink | null {
  return store.leetcode;
}

export function setLeetCode(link: LeetCodeLink | null) {
  store.leetcode = link;
  scheduleSave();
  window.dispatchEvent(new Event("prep-leetcode"));
}

/* ---- daily goal (streak card) ---- */

export function getGoalStored(): number | null {
  return store.goal;
}

export function setGoalStored(n: number) {
  store.goal = n;
  scheduleSave();
}

/* ---- custom flashcards ---- */

export function getCustomCardsRaw(): StoredCustomCard[] {
  return store.customCards;
}

export function setCustomCardsRaw(cards: StoredCustomCard[]) {
  store.customCards = cards;
  scheduleSave();
}

/* ---- resume-where-you-left-off ---- */

/** The full path+query of the page you were last on (null if never recorded). */
export function getLastRoute(): string | null {
  return store.lastRoute;
}

/** Saved scroll Y for an exact route (path+query), or null if none recorded. */
export function getScrollFor(route: string): number | null {
  return store.scroll[route] ?? null;
}

export function exportJson(map: ProgressMap): string {
  return JSON.stringify(map, null, 2);
}

/* ---- progress-aware aggregation helpers (used by dashboard / sidebar) ---- */

export function roundStatuses(
  roundKey: string,
  get: (id: string) => Progress
): string[] {
  const list = TOPICS.filter((t) => t.roundKey === roundKey).map((t) => get(t.id).status);
  if (roundKey === "dsa") list.push(...PROBLEMS.map((p) => get(p.id).status));
  return list;
}
