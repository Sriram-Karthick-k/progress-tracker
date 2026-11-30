"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Pause, Play, SlidersHorizontal, Square, Volume2, VolumeX } from "lucide-react";

// Read aloud, with the words highlighted as they are spoken.
//
//   - Select text in a note and it is read to you (toggle in the pill, bottom-right).
//   - "Read this note" reads the whole note from where you are scrolled to, skipping code blocks
//     and diagrams, and scrolls along with the voice.
//
// Speech is the browser's built-in engine (window.speechSynthesis): nothing to install, nothing
// leaves your machine. It reports every word it speaks (the `boundary` event); the current word and
// its sentence are painted with the CSS Custom Highlight API (`::highlight(ra-word)` and
// `::highlight(ra-sentence)` in globals.css), which never touches the note's DOM. Engines that do
// not report words still get the sentence highlight.
//
// How: the text to speak is built from the page's text nodes, remembering which node and offset
// every character came from, so a spoken character index can be turned back into a spot on the page.

const KEY = "notebookReadAloud.v1";
type Prefs = { on: boolean; rate: number; voice: string; follow: boolean }; // voice "" = best English voice
const DEFAULTS: Prefs = { on: true, rate: 1, voice: "", follow: true };

const SETTLE_MS = 400; // wait for a selection to stop changing before reading it
const CHUNK = 200; // browsers cut off long utterances (Chrome stops after ~15s), so speak in pieces
const MAX_SELECTION_CHARS = 8000; // select-all should not read for ten minutes

const SKIP_ALWAYS = "svg, script, style, button, textarea, input, .md-anchor";
const SKIP_NOTE = "pre, figure.md-code, figure.md-diagram, .md-excalidraw-wrap"; // whole-note reading skips code and diagrams
const BLOCK = "p, li, h1, h2, h3, h4, h5, h6, td, th, blockquote, pre, summary, figcaption, dt, dd";

type Seg = { start: number; end: number; node: Text; off: number }; // full[start,end) is node.data[off, off + end - start)
type Plan = { full: string; segs: Seg[]; chunks: [number, number][] };
type Piece = { node: Text; from: number; to: number };
type Status = "idle" | "reading" | "paused";
type Mode = "selection" | "note" | "sample";
type Registry = { set(name: string, value: unknown): void; delete(name: string): void };

/* ------------------------------- highlighting ------------------------------- */

const registry = (): Registry | undefined =>
  typeof CSS !== "undefined" ? (CSS as unknown as { highlights?: Registry }).highlights : undefined;

function mark(name: string, ranges: Range[]) {
  const reg = registry();
  const Highlight = (window as unknown as { Highlight?: new (...r: Range[]) => unknown }).Highlight;
  if (!reg || !Highlight) return;
  if (ranges.length) reg.set(name, new Highlight(...ranges));
  else reg.delete(name);
}
const clearMarks = () => {
  registry()?.delete("ra-sentence");
  registry()?.delete("ra-word");
};

/* ------------------------- page text <-> spoken text ------------------------- */

// text inside a closed <details> (a quiz answer) is not on screen, so it is not read
function hidden(n: Text): boolean {
  const el = n.parentElement;
  const d = el?.closest("details");
  return !!d && !d.open && !el?.closest("summary");
}

function textPieces(root: Node, range: Range | null, skip: string): Piece[] {
  const out: Piece[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => {
      const el = n.parentElement;
      if (!el || el.closest(SKIP_ALWAYS) || (skip && el.closest(skip)) || hidden(n as Text)) return NodeFilter.FILTER_REJECT;
      if (range && !range.intersectsNode(n)) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  for (let n = walker.nextNode() as Text | null; n; n = walker.nextNode() as Text | null) {
    let from = 0;
    let to = n.data.length;
    if (range) {
      if (n === range.startContainer) from = range.startOffset;
      if (n === range.endContainer) to = range.endOffset;
    }
    if (to > from) out.push({ node: n, from, to });
  }
  return out;
}

const blockOf = (n: Text) => n.parentElement?.closest(BLOCK) ?? n.parentElement;

// Sentence-ish pieces of at most ~CHUNK characters, as [start, end) positions in `full`.
function chunkRanges(full: string, from = 0): [number, number][] {
  const out: [number, number][] = [];
  let i = from;
  while (i < full.length) {
    while (i < full.length && /\s/.test(full[i])) i++;
    if (i >= full.length) break;
    let end = Math.min(full.length, i + CHUNK);
    if (end < full.length) {
      const win = full.slice(i, end);
      const last = [...win.matchAll(/[.!?;:]\s/g)].pop();
      if (last && last.index !== undefined && last.index + 1 > 40) end = i + last.index + 1;
      else {
        const sp = win.lastIndexOf(" ");
        if (sp > 40) end = i + sp;
      }
    }
    out.push([i, end]);
    i = end;
  }
  return out;
}

// One string to speak, plus a map from every character back to the node it came from. Where one
// block ends and the next begins (paragraph, list item, heading, table cell) a "." or "," is added
// to the spoken text so the voice pauses; those added characters belong to no node.
function buildPlan(pieces: Piece[], fromScreen = false): Plan {
  let full = "";
  const segs: Seg[] = [];
  let prev: Element | null = null;
  for (const { node, from, to } of pieces) {
    const text = node.data.slice(from, to);
    if (!text.trim()) {
      if (full && !/\s$/.test(full)) full += " "; // keep the space between two inline elements
      continue;
    }
    const block = blockOf(node);
    if (prev && block !== prev && full) {
      const cells = /^(TD|TH)$/.test(block?.tagName ?? "") && /^(TD|TH)$/.test(prev.tagName);
      if (!/[.!?:;,]\s*$/.test(full)) full += cells ? "," : ".";
      full += " ";
    }
    segs.push({ start: full.length, end: full.length + text.length, node, off: from });
    full += text;
    prev = block;
  }

  let startPos = 0;
  if (fromScreen && window.scrollY > 40) {
    // start at the first text that is on screen (or below), so "read this note" resumes where you are
    for (const s of segs) {
      const r = document.createRange();
      r.selectNodeContents(s.node);
      if (r.getBoundingClientRect().bottom > 70) {
        startPos = s.start;
        break;
      }
    }
  }
  return { full, segs, chunks: chunkRanges(full, startPos) };
}

// the pieces of the page that hold full[start, end), one Range per text node
function rangesFor(plan: Plan, start: number, end: number): Range[] {
  const out: Range[] = [];
  for (const s of plan.segs) {
    if (s.end <= start) continue;
    if (s.start >= end) break;
    const a = Math.max(start, s.start);
    const b = Math.min(end, s.end);
    try {
      const r = document.createRange();
      r.setStart(s.node, s.off + (a - s.start));
      r.setEnd(s.node, s.off + (b - s.start));
      out.push(r);
    } catch {
      /* the note was updated live and that text is gone: skip it */
    }
  }
  return out;
}

/* ---------------------------------- voices ---------------------------------- */

function loadPrefs(): Prefs {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || "{}") };
  } catch {
    return DEFAULTS;
  }
}

// the nicest English voice we can find ("Natural" voices are Edge's neural ones), else the default
function bestVoice(voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | undefined {
  const en = voices.filter((v) => v.lang.toLowerCase().startsWith("en"));
  return en.find((v) => /natural/i.test(v.name)) ?? en.find((v) => v.default) ?? en[0];
}

/* -------------------------------- component -------------------------------- */

export function ReadAloud() {
  const [supported, setSupported] = useState(false);
  const [prefs, setPrefs] = useState<Prefs>(DEFAULTS);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [status, setStatus] = useState<Status>("idle");
  const [panel, setPanel] = useState(false);

  // refs so the long-lived listeners below always see the latest values without re-subscribing
  const prefsRef = useRef(prefs);
  const voicesRef = useRef(voices);
  const gen = useRef(0); // bumped on every play/stop so a cancelled utterance cannot restart or flip the UI
  const mode = useRef<Mode>("selection");
  const planRef = useRef<Plan | null>(null); // what is being read, and where we are in it (for pause/resume)
  const posRef = useRef(0);
  const suppressUntil = useRef(0); // our own selection clearing must not look like the user's
  const userScroll = useRef(0); // when the reader last scrolled by hand: do not fight them
  prefsRef.current = prefs;
  voicesRef.current = voices;

  const stop = useCallback(() => {
    gen.current++;
    window.speechSynthesis?.cancel();
    clearMarks();
    planRef.current = null;
    setStatus("idle");
  }, []);

  const play = useCallback((plan: Plan, as: Mode) => {
    const synth = window.speechSynthesis;
    const mine = ++gen.current;
    synth.cancel();
    synth.resume(); // a cancel while paused can leave the engine paused
    mode.current = as;
    planRef.current = plan;
    posRef.current = plan.chunks[0]?.[0] ?? 0;
    setStatus(plan.chunks.length ? "reading" : "idle");
    if (!plan.chunks.length) return;

    const finish = () => {
      if (gen.current !== mine) return;
      gen.current++;
      clearMarks();
      setStatus("idle");
    };
    // one piece at a time, so speed and voice changes apply at once and stop/pause are exact
    const run = (i: number) => {
      if (gen.current !== mine) return;
      if (i >= plan.chunks.length) return finish();
      const [a, b] = plan.chunks[i];
      const p = prefsRef.current;
      const all = voicesRef.current.length ? voicesRef.current : synth.getVoices();
      // Brave's fingerprinting protection can hide the voice list: then the system default voice speaks
      const voice = all.find((v) => v.name === p.voice) ?? bestVoice(all);
      const u = new SpeechSynthesisUtterance(plan.full.slice(a, b));
      u.rate = p.rate;
      if (voice) {
        u.voice = voice;
        u.lang = voice.lang;
      } else u.lang = "en-US";
      u.onstart = () => {
        if (gen.current !== mine) return;
        posRef.current = a;
        mark("ra-sentence", rangesFor(plan, a, b));
      };
      u.onboundary = (e) => {
        if (gen.current !== mine || (e.name && e.name !== "word")) return;
        let s = a + e.charIndex;
        while (s < b && /\s/.test(plan.full[s])) s++;
        posRef.current = s;
        let t = s;
        while (t < b && !/\s/.test(plan.full[t])) t++;
        const word = rangesFor(plan, s, t);
        mark("ra-word", word);
        // keep the spoken word in view, unless you have just scrolled yourself
        const r = word[0]?.getBoundingClientRect();
        if (r && prefsRef.current.follow && Date.now() - userScroll.current > 3500 && (r.top < 90 || r.bottom > window.innerHeight - 110)) {
          window.scrollBy({ top: r.top - window.innerHeight * 0.35, behavior: "smooth" });
        }
      };
      u.onend = () => run(i + 1);
      u.onerror = (e) => {
        if (gen.current !== mine || e.error === "interrupted" || e.error === "canceled") return;
        run(i + 1); // a piece the engine could not speak: carry on with the next
      };
      synth.speak(u);
    };
    // Chromium can silently drop a speak() issued in the same tick as cancel(), so give it a moment
    window.setTimeout(() => run(0), 60);
  }, []);

  const startNote = useCallback(() => {
    const body = document.querySelector("article .md-body");
    if (!body) return;
    play(buildPlan(textPieces(body, null, SKIP_NOTE), true), "note");
  }, [play]);

  const sample = useCallback(() => {
    const full = "This is how your notes will sound, with every word highlighted as it is read.";
    play({ full, segs: [], chunks: [[0, full.length]] }, "sample");
  }, [play]);

  // The engine's own pause()/resume() is unreliable with Windows voices, so "pause" stops the voice
  // right here (the highlight stays) and "resume" starts again from the word we stopped at.
  const togglePause = useCallback(() => {
    const plan = planRef.current;
    if (!plan) return;
    if (status === "paused") {
      play({ ...plan, chunks: chunkRanges(plan.full, posRef.current) }, mode.current);
    } else {
      gen.current++;
      window.speechSynthesis.cancel();
      setStatus("paused");
    }
  }, [status, play]);

  useEffect(() => {
    if (!("speechSynthesis" in window)) return;
    setSupported(true);
    setPrefs(loadPrefs());
    const synth = window.speechSynthesis;
    const refresh = () => setVoices(synth.getVoices());
    refresh();
    synth.addEventListener?.("voiceschanged", refresh); // voices load asynchronously
    return () => synth.removeEventListener?.("voiceschanged", refresh);
  }, []);

  // the listeners: read a settled selection inside a note; stop on Esc or a click elsewhere
  useEffect(() => {
    if (!supported) return;
    let timer: number | undefined;
    let pointerDown = false;

    // the selected range, if it is inside a note's text (not the sidebar, an editor or a button)
    const selectedRange = (): Range | null => {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || sel.rangeCount === 0) return null;
      const node = sel.anchorNode;
      const el = node instanceof Element ? node : node?.parentElement;
      if (!el || !el.closest("article")) return null;
      if (el.closest("textarea, input, [contenteditable='true'], .excalidraw, button, [data-ra-ui]")) return null;
      return sel.toString().trim() ? sel.getRangeAt(0).cloneRange() : null;
    };

    const check = () => {
      if (pointerDown || Date.now() < suppressUntil.current || !prefsRef.current.on) return;
      const range = selectedRange();
      if (!range) return;
      const c = range.commonAncestorContainer;
      const root = c.nodeType === Node.ELEMENT_NODE ? c : (c.parentNode as Node);
      const plan = buildPlan(textPieces(root, range, ""));
      plan.chunks = plan.chunks.filter(([a]) => a < MAX_SELECTION_CHARS);
      if (!plan.chunks.length) return;
      // replace the browser's selection with our own highlight (the selection would paint over it)
      suppressUntil.current = Date.now() + 500;
      window.getSelection()?.removeAllRanges();
      play(plan, "selection");
    };
    const schedule = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(check, SETTLE_MS);
    };
    const down = (e: PointerEvent) => {
      pointerDown = true;
      // clicking elsewhere ends a selection reading (a note reading keeps going until you stop it)
      if (mode.current === "selection" && !(e.target as Element | null)?.closest?.("[data-ra-ui]")) stop();
    };
    const up = () => {
      pointerDown = false;
      schedule();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") stop();
      else if (["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "].includes(e.key)) userScroll.current = Date.now();
    };
    const manual = () => {
      userScroll.current = Date.now();
    };

    document.addEventListener("selectionchange", schedule);
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("pointerup", up, true);
    window.addEventListener("pointercancel", up, true);
    window.addEventListener("keydown", key);
    window.addEventListener("wheel", manual, { passive: true });
    window.addEventListener("touchmove", manual, { passive: true });
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("selectionchange", schedule);
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("pointercancel", up, true);
      window.removeEventListener("keydown", key);
      window.removeEventListener("wheel", manual);
      window.removeEventListener("touchmove", manual);
      stop(); // leaving the page ends the speech
    };
  }, [supported, play, stop]);

  const update = (patch: Partial<Prefs>) => {
    const next = { ...prefsRef.current, ...patch };
    setPrefs(next);
    prefsRef.current = next;
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      /* private window: the choice just is not remembered */
    }
    if (patch.on === false && mode.current === "selection") stop();
  };

  if (!supported) return null;

  const sorted = [...voices].sort(
    (a, b) => Number(!a.lang.toLowerCase().startsWith("en")) - Number(!b.lang.toLowerCase().startsWith("en")) || a.name.localeCompare(b.name)
  );
  const iconBtn = "grid h-8 w-8 place-items-center rounded-full text-slate-300 transition hover:bg-white/10 hover:text-white";
  const busy = status !== "idle";

  return (
    <div className="fixed bottom-4 right-4 z-30" data-ra-ui>
      {panel && (
        <div className="absolute bottom-full right-0 mb-2 w-72 rounded-2xl border border-white/10 bg-slate-900 p-4 text-sm shadow-card">
          <div className="mb-3 font-semibold text-white">Read aloud</div>
          <label className="mb-1 block text-xs text-slate-400" htmlFor="ra-voice">
            Voice
          </label>
          <select
            id="ra-voice"
            value={prefs.voice}
            onChange={(e) => update({ voice: e.target.value })}
            className="mb-3 w-full rounded-lg border border-white/10 bg-slate-950 px-2 py-1.5 text-slate-200"
          >
            <option value="">Automatic (best English voice)</option>
            {sorted.map((v) => (
              <option key={v.name} value={v.name}>
                {v.name} ({v.lang})
              </option>
            ))}
          </select>
          <label className="mb-1 flex justify-between text-xs text-slate-400" htmlFor="ra-rate">
            <span>Speed</span>
            <span className="tabular-nums">{prefs.rate.toFixed(1)}×</span>
          </label>
          <input
            id="ra-rate"
            type="range"
            min={0.6}
            max={1.6}
            step={0.1}
            value={prefs.rate}
            onChange={(e) => update({ rate: Number(e.target.value) })}
            className="mb-3 w-full accent-indigo-500"
          />
          <label className="mb-3 flex cursor-pointer items-center gap-2 text-xs text-slate-300">
            <input type="checkbox" checked={prefs.follow} onChange={(e) => update({ follow: e.target.checked })} className="accent-indigo-500" />
            Scroll along with the voice
          </label>
          {voices.length === 0 && (
            <p className="mb-3 rounded-lg bg-amber-500/10 px-2.5 py-2 text-xs leading-relaxed text-amber-200">
              Your browser lists no voices. In Brave, Shields can hide them (lion icon, Advanced view, Block fingerprinting: set it to Standard or Disabled for this site). The default voice is still used.
            </p>
          )}
          <button
            onClick={sample}
            className="rounded-lg border border-white/10 px-3 py-1.5 text-xs text-slate-200 transition hover:border-indigo-400/50 hover:text-white"
          >
            Test voice
          </button>
          <p className="mt-3 text-xs leading-relaxed text-slate-500">
            Select text in a note to hear it, or press play to read the whole note from where you are. Double-click a word to hear just that word. Esc stops.
          </p>
        </div>
      )}
      <div className="flex items-center gap-0.5 rounded-full border border-white/10 bg-slate-900/90 p-1 shadow-card backdrop-blur">
        {busy ? (
          <>
            <button
              onClick={togglePause}
              aria-label={status === "paused" ? "Resume reading" : "Pause reading"}
              title={status === "paused" ? "Resume" : "Pause"}
              className={`${iconBtn} text-indigo-300`}
            >
              {status === "paused" ? <Play size={15} className="fill-current" /> : <Pause size={15} className="fill-current" />}
            </button>
            <button onClick={stop} aria-label="Stop reading" title="Stop" className={iconBtn}>
              <Square size={13} className="fill-current" />
            </button>
          </>
        ) : (
          <button onClick={startNote} aria-label="Read this note aloud" title="Read this note aloud (from where you are)" className={iconBtn}>
            <Play size={15} className="fill-current" />
          </button>
        )}
        <button
          onClick={() => update({ on: !prefs.on })}
          aria-pressed={prefs.on}
          aria-label={prefs.on ? "Reading selected text is on: select text to hear it. Click to turn off" : "Reading selected text is off. Click to turn on"}
          title={prefs.on ? "Read selected text: on" : "Read selected text: off"}
          className={`${iconBtn} ${prefs.on ? "text-indigo-300" : ""}`}
        >
          {prefs.on ? <Volume2 size={16} /> : <VolumeX size={16} />}
        </button>
        <button onClick={() => setPanel((o) => !o)} aria-expanded={panel} aria-label="Voice and speed" title="Voice and speed" className={iconBtn}>
          <SlidersHorizontal size={15} />
        </button>
      </div>
    </div>
  );
}
