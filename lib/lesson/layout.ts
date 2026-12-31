import ELK from "elkjs/lib/elk.bundled.js";
import type { AssetName } from "./assets";
import { layoutBlocks, ICON_BOX, MOMENT, parseLayout, textW, type Group, type Link, type Node, type Parsed } from "./layoutSource";
import { meetOutline, type ShapeTone } from "./shapes";
import type { AnyLesson } from "./types";
import { isSlides } from "./types";

// Automatic placement of a diagram with ELK (elkjs): a layout engine that orders the boxes to cut crossings and routes every line around the
// others with right angles. ELK works asynchronously, so it runs once, when a lesson is made (lib/lesson/lessonGen.ts), and the lesson is saved with the
// result: the <layout> is replaced by shapes at exact positions, one overlay of lines and labels, and the animations. Nothing here runs in the
// player. Server side only. The block itself is described in layoutSource.ts.

// ---- placing ---------------------------------------------------------------------------------------------------------------------------------

type Pt = { x: number; y: number };
type Placed = { nodes: Map<string, { x: number; y: number }>; groups: { x: number; y: number; w: number; h: number; g: Group }[]; edges: { link: Link; pts: Pt[]; label?: { x: number; y: number; w: number; h: number; text: string } }[]; w: number; h: number };

const SPACING = {
  roomy: { node: "46", layer: "96", edgeNode: "28", edge: "18" },
  tight: { node: "28", layer: "62", edgeNode: "20", edge: "12" },
} as const;

const DIRS: Record<string, string> = { right: "RIGHT", down: "DOWN", left: "LEFT", up: "UP" };

type ElkNode = { id: string; x?: number; y?: number; width?: number; height?: number; children?: ElkNode[]; edges?: unknown[]; labels?: { x: number; y: number; width: number; height: number; text: string }[]; sections?: { startPoint: Pt; endPoint: Pt; bendPoints?: Pt[] }[]; container?: string };

async function place(p: Parsed, dir: string, spacing: keyof typeof SPACING, wrap?: number): Promise<Placed> {
  const elk = new ELK();
  const s = SPACING[spacing];
  const labelBox = (t: string) => ({ width: Math.ceil(textW(t, 20, true) + 26), height: 34 });
  const byId = new Map(p.nodes.map((n) => [n.id, n]));
  const grouped = new Set(p.groups.flatMap((g) => g.members));
  const leaf = (n: Node) => ({ id: n.id, width: n.w, height: n.h });
  const root = {
    id: "root",
    layoutOptions: {
      "elk.algorithm": "layered",
      "elk.direction": dir,
      "elk.spacing.nodeNode": s.node,
      "elk.layered.spacing.nodeNodeBetweenLayers": s.layer,
      "elk.layered.spacing.edgeNodeBetweenLayers": s.edgeNode,
      "elk.spacing.edgeNode": s.edgeNode,
      "elk.spacing.edgeEdge": s.edge,
      "elk.edgeRouting": "ORTHOGONAL",
      "elk.layered.nodePlacement.strategy": "NETWORK_SIMPLEX",
      "elk.layered.crossingMinimization.strategy": "LAYER_SWEEP",
      "elk.layered.considerModelOrder.strategy": "NODES_AND_EDGES",
      "elk.hierarchyHandling": "INCLUDE_CHILDREN",
      "elk.layered.edgeLabels.sideSelection": "SMART_UP",
      "elk.padding": "[top=6,left=6,bottom=6,right=6]",
      // a long chain is folded into rows, so it keeps the shape of the region it has to fit
      ...(wrap ? { "elk.layered.wrapping.strategy": "MULTI_EDGE", "elk.aspectRatio": String(wrap), "elk.layered.wrapping.additionalEdgeSpacing": "24" } : {}),
    },
    children: [
      ...p.groups.map((g, i) => ({ id: `group${i}`, layoutOptions: { "elk.padding": "[top=48,left=24,bottom=24,right=24]" }, children: g.members.map((m) => leaf(byId.get(m)!)) })),
      ...p.nodes.filter((n) => !grouped.has(n.id)).map(leaf),
    ],
    edges: p.links.map((l, i) => ({ id: `e${i}`, sources: [l.from], targets: [l.to], labels: l.label ? [{ text: l.label, ...labelBox(l.label) }] : [] })),
  };
  const out = (await elk.layout(root as never)) as unknown as ElkNode;
  const nodes = new Map<string, { x: number; y: number }>();
  const groups: Placed["groups"] = [];
  const offset = new Map<string, Pt>([["root", { x: 0, y: 0 }]]);
  const walk = (n: ElkNode, ox: number, oy: number) => {
    for (const c of n.children ?? []) {
      const x = ox + (c.x ?? 0);
      const y = oy + (c.y ?? 0);
      if (c.id.startsWith("group")) {
        groups.push({ x, y, w: c.width ?? 0, h: c.height ?? 0, g: p.groups[+c.id.slice(5)] });
        offset.set(c.id, { x, y });
        walk(c, x, y);
      } else nodes.set(c.id, { x, y });
    }
  };
  walk(out, 0, 0);

  const edges: Placed["edges"] = [];
  for (const e of (out.edges ?? []) as ElkNode[]) {
    const link = p.links[+e.id.slice(1)];
    const o = offset.get(e.container ?? "root") ?? { x: 0, y: 0 };
    const sec = e.sections?.[0];
    if (!sec) continue;
    let pts = [sec.startPoint, ...(sec.bendPoints ?? []), sec.endPoint].map((q) => ({ x: q.x + o.x, y: q.y + o.y }));
    // the ends meet the real outline of a round or angled shape, not the corner of its box
    const a = byId.get(link.from)!;
    const b = byId.get(link.to)!;
    const pa = nodes.get(a.id)!;
    const pb = nodes.get(b.id)!;
    if (pts.length >= 2) {
      const first = meetOutline(a.shape, { ...pa, w: a.w, h: a.h }, pts[1], pts[0]);
      const last = meetOutline(b.shape, { ...pb, w: b.w, h: b.h }, pts[pts.length - 2], pts[pts.length - 1]);
      pts = [first, ...pts.slice(1, -1), last];
    }
    const l = e.labels?.[0];
    edges.push({ link, pts, label: l ? { x: l.x + o.x, y: l.y + o.y, w: l.width, h: l.height, text: link.label } : undefined });
  }
  return { nodes, groups, edges, w: out.width ?? 0, h: out.height ?? 0 };
}

/** A polyline with rounded corners. */
function rounded(pts: Pt[], radius = 12): string {
  const f = (v: number) => +v.toFixed(1);
  let d = `M ${f(pts[0].x)} ${f(pts[0].y)}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const c = pts[i + 1];
    const l1 = Math.hypot(b.x - a.x, b.y - a.y);
    const l2 = Math.hypot(c.x - b.x, c.y - b.y);
    const r = Math.min(radius, l1 / 2, l2 / 2);
    if (r < 1) {
      d += ` L ${f(b.x)} ${f(b.y)}`;
      continue;
    }
    const k1 = { x: b.x - ((b.x - a.x) / l1) * r, y: b.y - ((b.y - a.y) / l1) * r };
    const k2 = { x: b.x + ((c.x - b.x) / l2) * r, y: b.y + ((c.y - b.y) / l2) * r };
    d += ` L ${f(k1.x)} ${f(k1.y)} Q ${f(b.x)} ${f(b.y)} ${f(k2.x)} ${f(k2.y)}`;
  }
  const last = pts[pts.length - 1];
  return `${d} L ${f(last.x)} ${f(last.y)}`;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const INK: Record<ShapeTone, string> = { neutral: "#94a3b8", indigo: "#818cf8", good: "#34d399", warn: "#fbbf24", bad: "#fb7185", cyan: "#22d3ee" };
const num = (v: string | undefined, d: number) => (v !== undefined && v.trim() !== "" && Number.isFinite(+v) ? +v : d);
const at = (moment: string | undefined, plus = 0) => {
  const base = moment && MOMENT.test(moment) ? (moment.startsWith("c") ? `var(--${moment})` : moment) : ".2s";
  return plus ? `calc(${base} + ${+plus.toFixed(2)}s)` : base;
};

export type Resolved = { html: string; problems: string[] };

let counter = 0;

/** Places one layout and writes what replaces it in the slide. */
export async function resolveLayout(b: { attrs: Record<string, string> ; inner: string }, index = 0): Promise<Resolved> {
  const parsed = parseLayout(b.attrs, b.inner);
  if (parsed.nodes.length === 0) return { html: "", problems: [] };
  const rx = num(b.attrs.x, 40);
  const ry = num(b.attrs.y, 16);
  const rw = Math.max(200, num(b.attrs.w, 1200));
  const rh = Math.max(120, num(b.attrs.h, 508));
  const title = b.attrs.title;
  const head = title ? 44 : 0;
  const availW = rw;
  const availH = rh - head;

  // the direction asked for, or the one that fits best; roomy spacing first, tight if it must
  const dirs = b.attrs.dir && DIRS[b.attrs.dir] ? [DIRS[b.attrs.dir]] : ["RIGHT", "DOWN"];
  let best: { placed: Placed; dir: string; fit: boolean; over: number; used: Parsed } | null = null;
  for (const dir of dirs) {
    for (const spacing of ["roomy", "tight", "compact", "folded"] as const) {
      const used = spacing === "compact" || spacing === "folded" ? parseLayout(b.attrs, b.inner, true) : parsed;
      const placed = await place(used, dir, spacing === "compact" || spacing === "folded" ? "tight" : spacing, spacing === "folded" ? availW / availH : undefined);
      const over = Math.max(placed.w / availW, placed.h / availH);
      // a few pixels over a region that has a margin of its own is still inside the stage
      const fit = over <= 1.05;
      const better = !best || (fit && !best.fit) || (fit === best.fit && (fit ? Math.abs(Math.log(placed.w / placed.h / (availW / availH))) < Math.abs(Math.log(best.placed.w / best.placed.h / (availW / availH))) : over < best.over));
      if (better) best = { placed, dir, fit, over, used };
      if (fit) break;
    }
  }
  const { placed, fit, over, used } = best!;
  const problems: string[] = [];
  void fit;
  void over;
  // a diagram bigger than its region is drawn smaller, to fit (never larger than it is); it is not sent back
  const k = Math.min(1, availW / Math.max(1, placed.w), availH / Math.max(1, placed.h));
  const lx = rx + (availW - placed.w * k) / 2;
  const ly = ry + head + Math.max(0, (availH - placed.h * k) / 2);
  // inside the wrapper everything is placed from its own top left corner
  const ox = 0;
  const oy = 0;
  const id = `ly${++counter}`;
  const gap = num(b.attrs.gap, 0.22);
  const delayOf = (own: Record<string, string> | undefined, i: number, extra = 0) => (own?.at && MOMENT.test(own.at) ? at(own.at) : at(b.attrs.at, i * gap + extra));
  const index$ = new Map(used.nodes.map((n, i) => [n.id, i]));
  // when each box arrives: its own `at` (a moment of the narration) or one after the other
  const arrives = new Map(used.nodes.map((n, i) => [n.id, delayOf(n.attrs, i)]));
  let html = "";
  void index;

  let titleHtml = "";
  if (title) titleHtml = `<div class="abs t-md b in-fade" style="left:${rx}px;top:${ry}px;--delay:${at(b.attrs.at)}">${esc(title)}</div>`;

  // groups sit behind everything
  if (placed.groups.length) {
    let svg = "";
    placed.groups.forEach((g) => {
      svg += `<rect x="${+(g.x - 0).toFixed(1)}" y="${+g.y.toFixed(1)}" width="${+g.w.toFixed(1)}" height="${+g.h.toFixed(1)}" rx="24" fill="#0c1428" stroke="${INK[g.g.tone]}" stroke-opacity=".55" stroke-width="2" stroke-dasharray="10 8"/>`;
      if (g.g.label) svg += `<text x="${+(g.x + 22).toFixed(1)}" y="${+(g.y + 31).toFixed(1)}" font-size="20" font-weight="700" letter-spacing="1.5" style="fill:${INK[g.g.tone]}">${esc(g.g.label.toUpperCase())}</text>`;
    });
    html += `<svg class="abs in-fade" style="left:${+ox.toFixed(1)}px;top:${+oy.toFixed(1)}px;z-index:0;--delay:${at(b.attrs.at)}" width="${+placed.w.toFixed(1)}" height="${+placed.h.toFixed(1)}" viewBox="0 0 ${+placed.w.toFixed(1)} ${+placed.h.toFixed(1)}">${svg}</svg>`;
  }

  // the lines and their labels, above the groups and under the boxes' own edges
  {
    let svg = `<defs>${(Object.keys(INK) as ShapeTone[]).map((t) => `<marker id="${id}-${t}" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="${INK[t]}"/></marker>`).join("")}</defs>`;
    let labels = "";
    placed.edges.forEach((e) => {
      const from = index$.get(e.link.from)!;
      const to = index$.get(e.link.to)!;
      // a line never comes before the boxes it joins: its own time, or a moment after the later of its two boxes
      const delay = `max(${delayOf(e.link.attrs, Math.max(from, to), 0.3)}, calc(${arrives.get(e.link.from)} + 0.3s), calc(${arrives.get(e.link.to)} + 0.3s))`;
      const tone = e.link.tone;
      const marker = (side: "end" | "start") => (e.link.arrows === "none" || (side === "start" && e.link.arrows !== "both") ? "" : ` marker-${side}="url(#${id}-${tone})"`);
      svg += `<path class="ln ${tone === "neutral" ? "" : tone} ${e.link.dashed ? "in-fade" : "draw"}"${e.link.dashed ? ' stroke-dasharray="11 9"' : ""} style="--delay:${delay}"${marker("end")}${marker("start")} d="${rounded(e.pts)}"/>`;
      if (e.label) {
        labels += `<g class="in-fade" style="--delay:${delay}"><rect x="${+e.label.x.toFixed(1)}" y="${+e.label.y.toFixed(1)}" width="${e.label.w}" height="${e.label.h}" rx="17" fill="#0e1527" stroke="rgba(148,163,184,.45)" stroke-width="1.5"/><text x="${+(e.label.x + e.label.w / 2).toFixed(1)}" y="${+(e.label.y + 24).toFixed(1)}" text-anchor="middle" font-size="20" font-weight="650">${esc(e.label.text)}</text></g>`;
      }
    });
    html += `<svg class="abs" style="left:${+ox.toFixed(1)}px;top:${+oy.toFixed(1)}px;z-index:1" width="${+placed.w.toFixed(1)}" height="${+placed.h.toFixed(1)}" viewBox="0 0 ${+placed.w.toFixed(1)} ${+placed.h.toFixed(1)}">${svg}${labels}</svg>`;
  }

  // the boxes
  used.nodes.forEach((n, i) => {
    const p = placed.nodes.get(n.id)!;
    const left = +(ox + p.x).toFixed(1);
    const top = +(oy + p.y).toFixed(1);
    const delay = arrives.get(n.id)!;
    const box = `left:${left}px;top:${top}px;width:${n.w}px;height:${n.h}px;z-index:2;--delay:${delay}`;
    if (n.asset) {
      const text = n.lines.map((l, k) => `<div class="abs tc b" style="left:0;top:${14 + ICON_BOX.h + 8 + k * 30}px;width:${n.w}px;font-size:24px;line-height:30px">${esc(l)}</div>`).join("");
      const sub = n.sub ? `<div class="abs tc muted" style="left:0;top:${14 + ICON_BOX.h + 8 + n.lines.length * 30}px;width:${n.w}px;font-size:20px;line-height:26px">${esc(n.sub)}</div>` : "";
      html += `<div id="${esc(n.id)}" class="abs in-pop" style="${box}"><shape type="rounded" tone="${n.tone}" class="abs" style="left:0;top:0;width:${n.w}px;height:${n.h}px"></shape><asset name="${n.asset}" class="abs" style="left:${(n.w - ICON_BOX.w) / 2}px;top:14px;width:${ICON_BOX.w}px;height:${ICON_BOX.h}px"></asset>${text}${sub}</div>`;
    } else {
      html += `<shape type="${n.shape}" id="${esc(n.id)}" text="${esc(n.lines.join("|"))}"${n.sub ? ` sub="${esc(n.sub)}"` : ""} tone="${n.tone}" class="abs in-pop" style="${box}"></shape>`;
    }
  });
  const wrapper = `<div class="abs" style="left:${+lx.toFixed(1)}px;top:${+ly.toFixed(1)}px;width:${+placed.w.toFixed(1)}px;height:${+placed.h.toFixed(1)}px;transform-origin:0 0;${k < 1 ? `scale:${+k.toFixed(4)};` : ""}">${html}</div>`;
  return { html: titleHtml + wrapper, problems };
}

/** Every layout of a slide placed; the slide as it will be stored, and what was wrong. */
export async function resolveSlide(html: string, label = ""): Promise<{ html: string; problems: string[] }> {
  const blocks = layoutBlocks(html);
  if (blocks.length === 0) return { html, problems: [] };
  let out = "";
  let at = 0;
  const problems: string[] = [];
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    let r: Resolved;
    try {
      r = await resolveLayout(b, i);
    } catch (e) {
      r = { html: "", problems: [`the layout engine could not place this diagram (${(e as Error).message || "unknown error"}). Simplify it: fewer nodes and links.`] };
    }
    r.problems.forEach((p) => problems.push(`${label}<layout> ${i + 1}: ${p}`));
    out += html.slice(at, b.start) + r.html;
    at = b.end;
  }
  return { html: out + html.slice(at), problems };
}

/** A lesson with every layout of every slide placed. Lessons of the older kind have none. */
export async function resolveLayouts(lesson: AnyLesson): Promise<{ lesson: AnyLesson; problems: string[] }> {
  if (!isSlides(lesson)) return { lesson, problems: [] };
  const problems: string[] = [];
  const steps = [];
  for (let i = 0; i < lesson.steps.length; i++) {
    const r = await resolveSlide(lesson.steps[i].slide, `Step ${i + 1}, slide, `);
    problems.push(...r.problems);
    steps.push({ ...lesson.steps[i], slide: r.html });
  }
  return { lesson: { ...lesson, steps }, problems };
}
