// Slides (lesson version 2): what a model may put on a slide, the page a slide is shown in, and when a cue is spoken. Pure, so
// the validator, the player and the tests share it.
//
// The model writes HTML, CSS and inline SVG. That is code of a kind, so it is never trusted: the checker below refuses anything
// that could run or load something, and the player still shows the slide in a frame with no scripts, no network and no way out
// (components/lesson/video/SlideStage.tsx). The checker is there so the model gets a sentence to fix, not so the page is safe.

import { expandArt } from "./art";
import { expandWorld } from "./camera";
import { dropLayouts } from "./layoutSource";
import { SLIDE } from "./types";

// ---- what a slide may contain ------------------------------------------------------------------------------------------------

const HTML_TAGS = [
  "div", "span", "p", "h1", "h2", "h3", "h4", "h5", "h6", "b", "i", "u", "s", "strong", "em", "small", "sub", "sup", "mark", "code", "pre", "kbd", "br", "hr",
  "ul", "ol", "li", "dl", "dt", "dd", "table", "thead", "tbody", "tfoot", "tr", "th", "td", "caption", "colgroup", "col",
  "section", "article", "header", "footer", "figure", "figcaption", "main", "aside", "nav", "blockquote", "q", "abbr", "style", "icon", "asset", "shape", "layout", "node", "link", "group", "world", "camera", "view",
];
const SVG_TAGS = [
  "svg", "g", "path", "rect", "circle", "ellipse", "line", "polyline", "polygon", "text", "tspan", "textpath", "defs", "use", "symbol", "lineargradient",
  "radialgradient", "stop", "clippath", "mask", "marker", "pattern", "title", "desc", "foreignobject", "filter", "fegaussianblur", "feoffset", "feflood",
  "fecomposite", "feblend", "fecolormatrix", "femerge", "femergenode", "fedropshadow", "femorphology",
];
export const ALLOWED_TAGS = new Set([...HTML_TAGS, ...SVG_TAGS]);
export const DEFS_ALLOWED_TAGS = new Set(SVG_TAGS.filter((t) => t !== "svg" && t !== "foreignobject"));
// ---- cues: the words of the narration the slide can start things on ------------------------------------------------------------

const norm = (w: string) => w.toLowerCase().replace(/[^a-z0-9']/g, "");
const tokens = (s: string) => s.split(/\s+/).map(norm).filter(Boolean);

/** Where a cue's words first appear in the narration's words (the index of its first word), or -1. */
export function findPhrase(sayWords: string[], cue: string): number {
  const want = tokens(cue);
  if (want.length === 0) return -1;
  const have = sayWords.map(norm);
  for (let i = 0; i + want.length <= have.length; i++) {
    if (want.every((w, k) => have[i + k] === w)) return i;
  }
  return -1;
}

/** The second (from the start of the step) at which each cue begins to be spoken; `null` for one that is not in the words. */
export function cueTimes(words: { text: string; t: number }[], cues: string[]): (number | null)[] {
  return cues.map((c) => {
    const i = findPhrase(words.map((w) => w.text), c);
    return i < 0 ? null : +words[i].t.toFixed(3);
  });
}

/** The custom properties a slide's CSS can use as an `animation-delay`: `--c0`… for each cue, and the step's own timing. All in seconds. */
export function slideVars(cues: (number | null)[], timing: { lead: number; speech: number; dur: number }): Record<string, string> {
  const vars: Record<string, string> = {
    "--lead": `${timing.lead}s`,
    "--speech": `${timing.speech}s`,
    "--end": `${+(timing.lead + timing.speech).toFixed(3)}s`,
    "--step": `${timing.dur}s`,
  };
  for (let i = 0; i < SLIDE.maxCues; i++) vars[`--c${i}`] = `${+((cues[i] ?? timing.lead)).toFixed(3)}s`;
  return vars;
}

// ---- the page a slide is shown in --------------------------------------------------------------------------------------------

const KEYFRAMES = `
@keyframes k-in{from{opacity:0;translate:0 28px}}
@keyframes k-in-down{from{opacity:0;translate:0 -28px}}
@keyframes k-in-left{from{opacity:0;translate:-56px 0}}
@keyframes k-in-right{from{opacity:0;translate:56px 0}}
@keyframes k-in-pop{from{opacity:0;scale:.6}60%{opacity:1}}
@keyframes k-in-fade{from{opacity:0}}
@keyframes k-in-blur{from{opacity:0;filter:blur(16px)}}
@keyframes k-in-zoom{from{opacity:0;scale:1.22}}
@keyframes k-out{to{opacity:0}}
@keyframes k-wipe{from{clip-path:inset(0 100% 0 0)}to{clip-path:inset(0 0 0 0)}}
@keyframes k-enter-left{from{opacity:0;translate:-480px 0}}
@keyframes k-enter-right{from{opacity:0;translate:480px 0}}
@keyframes k-shake{20%,60%{translate:-10px 0}40%,80%{translate:10px 0}}
@keyframes k-slide-x{from{translate:var(--x0,-400px) 0}to{translate:var(--x1,0px) 0}}
@keyframes k-slide-y{from{translate:0 var(--y0,-200px)}to{translate:0 var(--y1,0px)}}
@keyframes k-draw{0%{stroke-dashoffset:var(--len,3000);marker-start:none;marker-end:none}88%{marker-start:none;marker-end:none}100%{stroke-dashoffset:0}}
@keyframes k-flow{to{stroke-dashoffset:-52}}
@keyframes k-pulse{50%{scale:1.07;opacity:.82}}
@keyframes k-glow{50%{filter:drop-shadow(0 0 14px currentColor)}}
@keyframes k-float{50%{translate:0 -10px}}
@keyframes k-flame{to{scale:.88 1.18}}
@keyframes k-spin{to{rotate:360deg}}
@keyframes k-blink{50%{opacity:.25}}
@keyframes k-travel{from{offset-distance:0%}to{offset-distance:100%}}
@keyframes k-grow-y{from{scale:1 0}}
@keyframes k-grow-x{from{scale:0 1}}
@keyframes k-type{from{clip-path:inset(0 100% 0 0)}to{clip-path:inset(0 0 0 0)}}
@property --n{syntax:"<integer>";initial-value:0;inherits:false}
@keyframes k-count{from{--n:var(--from,0)}to{--n:var(--to,100)}}
`;

const ENTER = [
  ["in", "k-in"], ["in-up", "k-in"], ["in-down", "k-in-down"], ["in-left", "k-in-left"], ["in-right", "k-in-right"], ["in-pop", "k-in-pop"], ["in-fade", "k-in-fade"],
  ["in-blur", "k-in-blur"], ["in-zoom", "k-in-zoom"], ["out", "k-out"], ["wipe", "k-wipe"], ["draw", "k-draw"], ["grow-y", "k-grow-y"], ["grow-x", "k-grow-x"],
  ["type", "k-type"], ["count", "k-count"], ["enter-left", "k-enter-left"], ["enter-right", "k-enter-right"], ["shake", "k-shake"], ["slide-x", "k-slide-x"], ["slide-y", "k-slide-y"],
];
const enterCss = ENTER.map(([c, k]) => `.${c}{animation-name:${k}}`).join("") +
  `.${ENTER.map(([c]) => c).join(",.")}{animation-duration:var(--dur,.7s);animation-delay:var(--delay,0s);animation-timing-function:var(--ease,cubic-bezier(.2,.8,.2,1));animation-fill-mode:both}`;
const staggerCss = Array.from({ length: 12 }, (_, i) => `.stagger>*:nth-child(${i + 1}){--i:${i}}`).join("") +
  `.stagger>*{animation:k-in .7s calc(var(--delay,0s) + var(--i,0)*var(--gap,.14s)) cubic-bezier(.2,.8,.2,1) both}`;

/** The stylesheet every slide starts from: the look of the video, layout helpers, and the animation classes that move on cue. */
export const KIT_CSS = `
:root{color-scheme:dark;--ink:#e2e8f0;--soft:#cbd5e1;--muted:#94a3b8;--faint:rgba(148,163,184,.5);--indigo:#818cf8;--violet:#a78bfa;--cyan:#22d3ee;--good:#34d399;--warn:#fbbf24;--bad:#fb7185;--pink:#f472b6;
--solid:#0e1527;--card:#0e1527;--line:rgba(148,163,184,.3);--font:"Inter Variable",Inter,system-ui,-apple-system,"Segoe UI",sans-serif;--mono:ui-monospace,"Cascadia Mono",Consolas,monospace}
*{box-sizing:border-box;margin:0;padding:0}
.card,.box,.glass,.pill{position:relative;z-index:2}
html,body{width:${SLIDE.width}px;height:720px;overflow:hidden;background:transparent;color:var(--ink);font-family:var(--font);font-size:26px;line-height:1.35;-webkit-font-smoothing:antialiased}
#stage{position:absolute;left:0;top:${SLIDE.top}px;width:${SLIDE.width}px;height:${SLIDE.height}px;overflow:hidden}
svg text{font-family:var(--font);fill:var(--ink)}
.fill{position:absolute;inset:0}.abs{position:absolute}.rel{position:relative}.pad{padding:24px 56px}.pad-sm{padding:16px 40px}
.row{display:flex;align-items:center}.col{display:flex;flex-direction:column}.center{display:flex;align-items:center;justify-content:center}.between{justify-content:space-between}.wrap{flex-wrap:wrap}.grow{flex:1;min-width:0}.start{align-items:flex-start}.end{align-items:flex-end}.stretch{align-items:stretch}.tc{text-align:center}
.gap-8{gap:8px}.gap-16{gap:16px}.gap-24{gap:24px}.gap-32{gap:32px}.gap-48{gap:48px}
.grid2{display:grid;grid-template-columns:1fr 1fr;gap:24px}.grid3{display:grid;grid-template-columns:repeat(3,1fr);gap:24px}.grid4{display:grid;grid-template-columns:repeat(4,1fr);gap:20px}
.t-xl{font-size:68px;font-weight:800;letter-spacing:-.025em;line-height:1.05}.t-lg{font-size:46px;font-weight:760;letter-spacing:-.015em;line-height:1.12}.t-md{font-size:32px;font-weight:650;line-height:1.2}.t-sm{font-size:24px;line-height:1.3}.t-xs{font-size:20px;line-height:1.3}
.stat{font-size:88px;font-weight:800;line-height:1;font-variant-numeric:tabular-nums;letter-spacing:-.03em}.mono{font-family:var(--mono)}.b{font-weight:700}.muted{color:var(--muted)}.soft{color:var(--soft)}
.upper{font-size:20px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:var(--muted)}
.c-indigo{color:var(--indigo)}.c-violet{color:var(--violet)}.c-cyan{color:var(--cyan)}.c-good{color:var(--good)}.c-warn{color:var(--warn)}.c-bad{color:var(--bad)}.c-pink{color:var(--pink)}
.grad{background:linear-gradient(90deg,#a5b4fc,#c4b5fd 55%,#f0abfc);-webkit-background-clip:text;background-clip:text;color:transparent}
/* surfaces are solid: a line or a shape behind a box must never show through the text on it. A tint is layered over the solid colour. */
.card,.box{background:var(--solid);border:1.5px solid var(--line);border-radius:22px;padding:22px 26px;box-shadow:0 18px 50px rgba(0,0,0,.35)}
.box{display:flex;align-items:center;justify-content:center;text-align:center;font-size:28px;font-weight:700;line-height:1.25;padding:10px 18px;border-radius:20px;border-width:2px}
.card.indigo,.box.indigo{border-color:rgba(129,140,248,.8);background:linear-gradient(160deg,rgba(99,102,241,.34),rgba(99,102,241,.1)),var(--solid)}
.card.good,.box.good{border-color:rgba(52,211,153,.8);background:linear-gradient(160deg,rgba(16,185,129,.3),rgba(16,185,129,.08)),var(--solid)}
.card.warn,.box.warn{border-color:rgba(251,191,36,.8);background:linear-gradient(160deg,rgba(245,158,11,.3),rgba(245,158,11,.08)),var(--solid)}
.card.bad,.box.bad{border-color:rgba(251,113,133,.8);background:linear-gradient(160deg,rgba(244,63,94,.3),rgba(244,63,94,.08)),var(--solid)}
.card.cyan,.box.cyan{border-color:rgba(34,211,238,.8);background:linear-gradient(160deg,rgba(6,182,212,.3),rgba(6,182,212,.08)),var(--solid)}
.glass{background:#131b30;border:1.5px solid rgba(255,255,255,.16);border-radius:22px}
.pill{display:inline-flex;align-items:center;gap:10px;padding:6px 18px;border-radius:999px;border:1.5px solid var(--line);background:#141c31;font-size:22px;font-weight:650;white-space:nowrap}
.pill.indigo{border-color:rgba(129,140,248,.8);background:linear-gradient(rgba(99,102,241,.28),rgba(99,102,241,.28)),var(--solid);color:#e0e7ff}.pill.good{border-color:rgba(52,211,153,.8);background:linear-gradient(rgba(16,185,129,.26),rgba(16,185,129,.26)),var(--solid);color:#d1fae5}
.pill.warn{border-color:rgba(251,191,36,.8);background:linear-gradient(rgba(245,158,11,.26),rgba(245,158,11,.26)),var(--solid);color:#fef3c7}.pill.bad{border-color:rgba(251,113,133,.8);background:linear-gradient(rgba(244,63,94,.26),rgba(244,63,94,.26)),var(--solid);color:#ffe4e6}
.dim{filter:brightness(.55) saturate(.65)}
.ln{fill:none;stroke:var(--muted);stroke-width:3;stroke-linecap:round;stroke-linejoin:round}.ln.indigo{stroke:var(--indigo)}.ln.good{stroke:var(--good)}.ln.warn{stroke:var(--warn)}.ln.bad{stroke:var(--bad)}.ln.cyan{stroke:var(--cyan)}
.fl{fill:#232b3c;stroke:var(--line);stroke-width:2}.fl.indigo{fill:#272d62;stroke:var(--indigo)}.fl.good{fill:#0e423e;stroke:var(--good)}
.fl.warn{fill:#4e3b1d;stroke:var(--warn)}.fl.bad{fill:#4e2034;stroke:var(--bad)}.fl.cyan{fill:#0b4255;stroke:var(--cyan)}
.flow{stroke-dasharray:12 14;animation:k-flow var(--dur,1s) linear infinite}
.pulse{animation:k-pulse var(--dur,1.8s) ease-in-out infinite}.glow{animation:k-glow var(--dur,2.2s) ease-in-out infinite}.float{animation:k-float var(--dur,3.4s) ease-in-out infinite}
.spin{animation:k-spin var(--dur,8s) linear infinite}.blink{animation:k-blink var(--dur,1.2s) ease-in-out infinite}
.draw{stroke-dasharray:var(--len,3000)}
.travel{position:absolute;left:0;top:0;offset-rotate:0deg;animation:k-travel var(--dur,1.6s) var(--delay,0s) var(--ease,ease-in-out) both}
.grow-y{transform-origin:50% 100%}.grow-x{transform-origin:0 50%}
.count{counter-reset:n var(--n)}.count::after{content:counter(n)}
.type{white-space:nowrap}
.ic{display:block;width:64px;height:64px;color:var(--ink);overflow:visible}
/* shapes: a solid fill with an outline; sh is filled and outlined, shl only a line, shi a light touch inside */
.shape{display:block;overflow:visible}.shape .sh{fill:var(--fill);stroke:var(--stroke);stroke-width:2.5;stroke-linejoin:round;stroke-linecap:round}.shape .shl{fill:none;stroke:var(--stroke);stroke-width:4;stroke-linecap:round;stroke-linejoin:round}.shape .shi{fill:#fff;fill-opacity:.1;stroke:none}
/* assets: coloured pictures; up to three colours are the slide's to change, gears turn and flames flicker by themselves */
.as{display:block;width:160px;height:auto;overflow:visible}
.as .k1{fill:var(--c1)}.as .k2{fill:var(--c2,var(--c1))}.as .k3{fill:var(--c3,var(--c1))}.as .s1{stroke:var(--c1)}.as .s2{stroke:var(--c2,var(--c1))}
.as .spin-slow{transform-box:fill-box;transform-origin:50% 50%;animation:k-spin 30s linear infinite}.as .spin-rev{transform-box:fill-box;transform-origin:50% 50%;animation:k-spin 22s linear infinite reverse}
.as .flame{transform-box:fill-box;transform-origin:50% 0;animation:k-flame .35s ease-in-out infinite alternate}
/* position helpers last, so abs wins over the relative position a card or a box sets for itself */
.rel{position:relative}.fill,.abs{position:absolute}
${KEYFRAMES}${enterCss}${staggerCss}
`;

export type SlideParts = { slide: string; style?: string; defs?: string; assets?: Record<string, string>; fontCss?: string };

/** The whole page for one slide: the CSP that forbids everything but inline style, the kit, the lesson's own CSS, shared symbols, the slide. */
export function slideDocument({ slide, style, defs, assets, fontCss }: SlideParts): string {
  return (
    `<!doctype html><html><head><meta charset="utf-8">` +
    `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; font-src 'self'; img-src data:">` +
    `<style>${KIT_CSS}</style>${fontCss ? `<style>${fontCss}</style>` : ""}${style ? `<style>${style}</style>` : ""}</head><body>` +
    (defs ? `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>${defs}</defs></svg>` : "") +
    `<div id="stage">${expandArt(expandWorld(dropLayouts(slide)), assets)}</div></body></html>`
  );
}
