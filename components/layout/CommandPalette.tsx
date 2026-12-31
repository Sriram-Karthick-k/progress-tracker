"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Search, CornerDownLeft, ExternalLink } from "lucide-react";
import { PROBLEMS, PATTERN_ORDER } from "@/lib/problems/seed-data";
import { RESOURCE_DOMAINS, topicProgressId } from "@/lib/learn";
import { ROADMAPS } from "@/lib/learn/roadmap";

// note hits also carry: match (the section heading, lower-case, used for ranking), text (the
// section's text, for the preview), hash (the heading anchor to jump to) and note (a Notebook hit).
type Hit = {
  group: string; title: string; sub: string; href: string; external?: boolean; body?: string;
  match?: string; text?: string; hash?: string; note?: boolean;
};
type LiveIndex = { hits: Hit[]; blind: number[] };
type NoteSearchSection = { h: string; id: string; t: string };
type NoteSearchEntry = { title: string; slug: string[]; sections: NoteSearchSection[] };

// Static search index, built once per session. Indexes everything that is fixed at build time: pages,
// roadmaps, topic hubs, every topic, every external resource link, patterns, and problems. What lives on disk and
// changes while the app runs is searched separately: the notebook (/api/notes/search), and videos, interviews, practice,
// English talks and weekly plans (/api/search/index).
function buildIndex(): Hit[] {
  const hits: Hit[] = [];

  // top-level pages
  [
    { title: "Dashboard", href: "/" },
    { title: "Weekly Plan", href: "/plan" },
    { title: "Activity Log", href: "/activity" },
    { title: "Notebook", href: "/notebook" },
    { title: "Roadmaps", href: "/roadmap" },
    { title: "Bookmarks", href: "/notes" },
    { title: "LeetCode Problems", href: "/problems" },
    { title: "Practice", href: "/practice" },
    { title: "Interview (voice rounds)", href: "/interview" },
    { title: "Video lessons (animated, with voice)", href: "/lessons" },
    { title: "Resources", href: "/resources" },
    { title: "Topics (every subject, with resources)", href: "/topics" },
    { title: "Appearance (theme, menu, accent, sizes, motion)", href: "/appearance" },
  ].forEach((p) => hits.push({ group: "Pages", title: p.title, sub: "go to page", href: p.href }));

  ROADMAPS.forEach((r) =>
    hits.push({ group: "Roadmaps", title: `${r.name} roadmap`, sub: "guided path", href: `/roadmap/${r.key}` })
  );

  RESOURCE_DOMAINS.forEach((d) => {
    hits.push({ group: "Resources", title: d.name, sub: "subject", href: `/resources/${d.key}` });
    d.sections.forEach((s) =>
      s.topics.forEach((t) => {
        const anchor = `/resources/${d.key}#${topicProgressId(d.key, t.id)}`;
        hits.push({ group: "Resources", title: t.title, sub: `${d.name} · ${s.title}`, href: anchor });
        // every individual resource link is searchable by label or source
        t.resources.forEach((r) =>
          hits.push({
            group: "Links",
            title: r.label,
            sub: `${r.by ? r.by + " · " : ""}${d.name}`,
            href: r.url,
            external: true,
          })
        );
      })
    );
  });

  PATTERN_ORDER.forEach((p) =>
    hits.push({ group: "Patterns", title: p, sub: "filter problems", href: `/problems?pattern=${encodeURIComponent(p)}` })
  );
  PROBLEMS.forEach((p) =>
    hits.push({
      group: "Problems",
      title: `${p.lcNumber}. ${p.title}`,
      sub: `${p.difficulty} · ${p.pattern}`,
      href: `/problems?q=${p.lcNumber}`,
    })
  );
  return hits;
}

function score(hit: Hit, q: string): number {
  const t = hit.match ?? hit.title.toLowerCase(); // a section hit is ranked on its heading, not the note title
  const s = hit.sub.toLowerCase();
  if (t.startsWith(q)) return 3;
  if (t.includes(q)) return 2;
  if (!hit.hash && s.includes(q)) return 1; // path match: note-level hits only, not every section of it
  if (hit.body?.includes(q)) return 1;
  return 0;
}

// a short "...around the match..." preview so a content-only hit is explained
function snippetAround(text: string, q: string): string {
  const i = text.toLowerCase().indexOf(q);
  if (i < 0) return text.slice(0, 80);
  const start = Math.max(0, i - 30);
  const end = Math.min(text.length, i + q.length + 50);
  return `${start > 0 ? "…" : ""}${text.slice(start, end)}${end < text.length ? "…" : ""}`;
}

export function CommandPalette() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const staticIndex = useMemo(buildIndex, []);
  const [notes, setNotes] = useState<NoteSearchEntry[]>([]);
  const [live, setLive] = useState<LiveIndex | null>(null);

  // Notes, videos, interviews, practice and plans are edited live on disk, so they can't be baked into buildIndex()
  // at module load: fetch them when the palette is first used, and again each time it opens so new things are found.
  const load = useCallback(() => {
    fetch("/api/notes/search")
      .then((r) => (r.ok ? r.json() : []))
      .then(setNotes)
      .catch(() => {});
    fetch("/api/search/index")
      .then((r) => (r.ok ? r.json() : null))
      .then((d: LiveIndex | null) => d && Array.isArray(d.hits) && setLive(d))
      .catch(() => {});
  }, []);
  useEffect(load, [load]);

  const index = useMemo<Hit[]>(() => {
    // One hit for the note itself (matched on its title/path and intro text) plus one per section,
    // so a search can open the exact section that matched.
    const noteHits: Hit[] = notes.flatMap((n) => {
      const href = `/notebook/${n.slug.join("/")}`;
      const sub = n.slug.join(" / ");
      const intro = n.sections.find((s) => !s.h);
      const short = n.title.split(" — ")[0]; // "4. SQL Cheat Sheet", so the section name stays visible
      const hits: Hit[] = [
        { group: "Notebook", title: n.title, sub, href, note: true, body: intro?.t.toLowerCase(), text: intro?.t },
      ];
      for (const s of n.sections) {
        if (!s.h) continue;
        hits.push({
          group: "Notebook", title: `${short} › ${s.h}`, match: s.h.toLowerCase(), sub, href,
          note: true, hash: s.id, body: s.t.toLowerCase(), text: s.t,
        });
      }
      return hits;
    });
    // A problem of a DSA practice session that is not finished is blind: its pattern must not show. Until the list of blind
    // ones is known, no problem shows its pattern.
    const blind = new Set(live?.blind ?? []);
    const base = staticIndex.map((h) => {
      if (h.group !== "Problems") return h;
      const n = Number(h.title.match(/^(\d+)\./)?.[1]);
      return !live || blind.has(n) ? { ...h, sub: h.sub.split(" · ")[0] } : h;
    });
    return [...base, ...(live?.hits ?? []), ...noteHits];
  }, [staticIndex, notes, live]);

  const close = useCallback(() => {
    setOpen(false);
    setQ("");
    setSel(0);
  }, []);

  // Cmd/Ctrl+K to open; also a custom event so a sidebar button can trigger it.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
      } else if (e.key === "Escape") {
        close();
      }
    }
    function onOpen() {
      setOpen(true);
    }
    window.addEventListener("keydown", onKey);
    window.addEventListener("open-cmdk", onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("open-cmdk", onOpen);
    };
  }, [close]);

  useEffect(() => {
    if (!open) return;
    load();
    setTimeout(() => inputRef.current?.focus(), 10);
  }, [open, load]);

  const results = useMemo(() => {
    const query = q.trim().toLowerCase();
    if (!query) return [];
    const ranked = index
      .map((h) => ({ h, sc: score(h, query) }))
      .filter((x) => x.sc > 0)
      .sort((a, b) => b.sc - a.sc);
    // at most 3 hits per note, so one long note cannot fill the whole list
    const perNote = new Map<string, number>();
    const out: Hit[] = [];
    for (const { h } of ranked) {
      if (h.note) {
        const n = perNote.get(h.href) ?? 0;
        if (n >= 3) continue;
        perNote.set(h.href, n + 1);
      }
      out.push(h);
      if (out.length === 12) break;
    }
    return out;
  }, [q, index]);

  function go(hit: Hit) {
    const query = q.trim();
    close();
    if (hit.external || hit.href.startsWith("http")) {
      window.open(hit.href, "_blank", "noopener,noreferrer");
      return;
    }
    if (hit.note) {
      // open the note AT the match: ?q= says what to highlight, #hash is the section's anchor
      const lq = query.toLowerCase();
      const found = !!query && !!(hit.body?.includes(lq) || hit.match?.includes(lq));
      router.push(`${hit.href}${found ? `?q=${encodeURIComponent(query)}` : ""}${hit.hash ? `#${hit.hash}` : ""}`);
      // already on this note? the page does not remount, so tell it to jump
      if (found) setTimeout(() => window.dispatchEvent(new CustomEvent("note-search-jump", { detail: { q: query, hash: hit.hash ?? "", path: hit.href } })), 250);
      return;
    }
    router.push(hit.href);
    // hash links need a manual nudge if already on the page
    const hash = hit.href.split("#")[1];
    if (hash) setTimeout(() => document.getElementById(hash)?.scrollIntoView({ behavior: "smooth" }), 300);
  }

  function onInputKey(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSel((s) => Math.min(results.length - 1, s + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSel((s) => Math.max(0, s - 1));
    } else if (e.key === "Enter" && results[sel]) {
      go(results[sel]);
    }
  }

  if (!open) return null;

  let lastGroup = "";

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/70 px-4 pt-[12vh] backdrop-blur-sm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div className="w-full max-w-xl overflow-hidden rounded-2xl border border-white/15 bg-slate-900 shadow-2xl">
        <div className="flex items-center gap-3 border-b border-white/10 px-4">
          <Search size={17} className="shrink-0 text-slate-500" />
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setSel(0);
            }}
            onKeyDown={onInputKey}
            placeholder="Search everything — videos, interviews, practice, notes, topics, problems…"
            className="w-full bg-transparent py-3.5 text-sm text-slate-100 outline-none placeholder:text-slate-600"
          />
          <kbd className="shrink-0 rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5 text-2xs text-slate-500">
            esc
          </kbd>
        </div>
        <div className="max-h-[50vh] overflow-y-auto p-2">
          {q.trim() === "" ? (
            <p className="px-3 py-6 text-center text-sm text-slate-600">
              Type to search across {index.length.toLocaleString()} items.
            </p>
          ) : results.length === 0 ? (
            <p className="px-3 py-6 text-center text-sm text-slate-600">No matches.</p>
          ) : (
            results.map((r, i) => {
              const header = r.group !== lastGroup ? r.group : null;
              lastGroup = r.group;
              const query = q.trim().toLowerCase();
              // title/sub didn't match -> this hit only matched in note body; show why
              const contentOnly = r.body && !(r.match ?? r.title.toLowerCase()).includes(query) && !r.sub.toLowerCase().includes(query);
              const shown = contentOnly ? snippetAround(r.text ?? r.body!, query) : r.sub;
              return (
                <div key={`${r.href}-${i}`}>
                  {header && (
                    <div className="px-3 pb-1 pt-2.5 text-2xs font-bold uppercase tracking-wider text-slate-600">
                      {header}
                    </div>
                  )}
                  <button
                    onClick={() => go(r)}
                    onMouseEnter={() => setSel(i)}
                    className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left transition ${
                      i === sel ? "bg-indigo-500/15 text-white" : "text-slate-300"
                    }`}
                  >
                    <span className="min-w-0 flex-1 truncate text-sm font-medium">{r.title}</span>
                    <span className="min-w-0 max-w-[45%] shrink truncate text-xs text-slate-500">{shown}</span>
                    {r.external ? (
                      <ExternalLink size={12} className="shrink-0 text-slate-500" />
                    ) : (
                      i === sel && <CornerDownLeft size={13} className="shrink-0 text-indigo-400" />
                    )}
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
