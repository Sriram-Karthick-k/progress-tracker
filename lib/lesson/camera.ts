// A camera over a large canvas, inside one slide. A slide can lay out a world much bigger than the stage (a whole architecture, side by side
// with the next part of it) and move a camera over it: the picture glides to another place, zooms in on a detail, and glides on, at the
// moments of the narration. It is the same as animating the stage's contents, so the video can still jump to any moment.
//
//   <world w="2600" h="1000">
//     … anything, placed with left/top in world pixels (shapes, assets, a <layout x y w h>) …
//   </world>
//   <camera>
//     <view x="0" y="0" w="1280"/>                          the first view: where the camera starts
//     <view at="c1" x="1300" y="0" w="1280" dur="1.6s"/>    glide to another place, when the phrase c1 is said
//     <view at="c3" x="1500" y="120" w="640"/>              zoom in (the narrower the view, the closer)
//   </camera>
//
// A view shows the part of the world that starts at x, y and is w wide (the stage is 1280 by 540, so a view's height follows from its width).
// Pure.

import { tagsOf } from "./markup";
import { SLIDE } from "./types";

const MOMENT = /^(?:c(?:[0-9]|1[01])|\d+(?:\.\d+)?s)$/;
export const EASES: Record<string, string> = { smooth: "cubic-bezier(.45,0,.2,1)", snap: "cubic-bezier(.2,.9,.1,1)", linear: "linear" };
const STAGE_H = SLIDE.height;
const STAGE_W = SLIDE.width;
const MAX_VIEWS = 10;

type Block = { attrs: Record<string, string>; inner: string; start: number; end: number };
type View = { x: number; y: number; w: number; at?: string; dur: number; ease: string };

function worlds(html: string): Block[] {
  const out: Block[] = [];
  for (const m of html.matchAll(/<world\b((?:\s+[^\s=>/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*>([\s\S]*?)<\/world\s*>/gi)) {
    out.push({ attrs: tagsOf(`<world${m[1]}>`)[0]?.attrs ?? {}, inner: m[2], start: m.index!, end: m.index! + m[0].length });
  }
  return out;
}

function cameras(html: string): { views: View[]; raw: Record<string, string>[]; count: number } {
  const raw: Record<string, string>[] = [];
  let count = 0;
  for (const m of html.matchAll(/<camera\b[^>]*>([\s\S]*?)<\/camera\s*>/gi)) {
    count++;
    tagsOf(m[1]).filter((t) => t.name === "view").forEach((t) => raw.push(t.attrs));
  }
  const num = (v: string | undefined, d: number) => (v !== undefined && v.trim() !== "" && Number.isFinite(+v) ? +v : d);
  const views = raw.map((a) => ({ x: num(a.x, 0), y: num(a.y, 0), w: num(a.w, STAGE_W), at: a.at, dur: Math.min(6, Math.max(0.2, num(a.dur?.replace(/s$/, ""), 1.4))), ease: a.ease ?? "smooth" }));
  return { views, raw, count };
}

/** The slide without its `<camera>` tags. */
const withoutCamera = (html: string) => html.replace(/<camera\b[^>]*>[\s\S]*?<\/camera\s*>/gi, "");

/** What a view does to the world: the scale, and where the world sits on the stage so that the view fills it. */
export function viewTransform(v: { x: number; y: number; w: number }): { scale: number; tx: number; ty: number } {
  const scale = STAGE_W / v.w;
  return { scale, tx: -v.x * scale, ty: -v.y * scale };
}

const f = (n: number) => +n.toFixed(3);
const at = (m: string) => (m.startsWith("c") ? `var(--${m})` : m);

/** The slide with its world and camera turned into one moving canvas. */
export function expandWorld(html: string): string {
  const ws = worlds(html);
  if (ws.length === 0) return withoutCamera(html);
  const w = ws[0];
  const W = Math.max(STAGE_W, +w.attrs.w || STAGE_W);
  const H = Math.max(STAGE_H, +w.attrs.h || STAGE_H);
  const { views } = cameras(html);
  const clamp = (v: View): View => {
    const w = Math.min(W, Math.max(320, v.w));
    const h = (w * STAGE_H) / STAGE_W;
    return { ...v, w, x: Math.min(Math.max(0, v.x), Math.max(0, W - w)), y: Math.min(Math.max(0, v.y), Math.max(0, H - h)) };
  };
  const list = (views.length ? views : [{ x: 0, y: 0, w: STAGE_W, dur: 1.4, ease: "smooth" } as View]).slice(0, MAX_VIEWS).map(clamp);
  const first = viewTransform(list[0]);
  let keyframes = "";
  const anims: string[] = [];
  for (let i = 1; i < list.length; i++) {
    const a = viewTransform(list[i - 1]);
    const b = viewTransform(list[i]);
    keyframes += `@keyframes wcam${i}{from{translate:${f(a.tx)}px ${f(a.ty)}px;scale:${f(a.scale)}}to{translate:${f(b.tx)}px ${f(b.ty)}px;scale:${f(b.scale)}}}`;
    const v = list[i];
    anims.push(`wcam${i} ${f(v.dur)}s ${v.at && MOMENT.test(v.at) ? at(v.at) : "0s"} ${EASES[v.ease] ?? EASES.smooth} forwards`);
  }
  const style = `<style>${keyframes}${anims.length ? `.world-cam{animation:${anims.join(",")}}` : ""}</style>`;
  const world = `<div class="world abs${anims.length ? " world-cam" : ""}" style="left:0;top:0;width:${f(W)}px;height:${f(H)}px;transform-origin:0 0;translate:${f(first.tx)}px ${f(first.ty)}px;scale:${f(first.scale)}">${w.inner}</div>`;
  return withoutCamera(html.slice(0, w.start) + style + world + html.slice(w.end));
}
