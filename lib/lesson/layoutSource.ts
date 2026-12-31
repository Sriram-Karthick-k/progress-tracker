// The <layout> block as a slide writes it: reading it, sizing its boxes and checking it. This half needs no layout engine, so the player and
// the checker can use it; the placement itself is in layout.ts (server only).
//
// Automatic placement of a diagram, so that a model writes what is connected to what and never a coordinate.
//
//   <layout title="Read path" at="c0" gap=".25s" dir="right|down">
//     <node id="web" asset="laptop" text="Browsers" sub="1M users"/>
//     <node id="api" shape="hexagon" text="API" tone="indigo"/>
//     <node id="db" shape="cylinder" text="Postgres" tone="good"/>
//     <link from="web" to="api" label="HTTPS"/>
//     <link from="api" to="db" tone="warn" dashed/>
//     <group label="Region A" contains="api,db"/>
//   </layout>
//
// The placement is done by ELK (elkjs), a layout engine that orders the boxes to cut crossings and routes every line around the others with
// right angles. ELK works asynchronously, so it runs once, when a lesson is made (lib/lesson/lessonGen.ts), and the lesson is saved with the result:
// the <layout> is replaced by shapes at exact positions, one overlay of lines and labels, and the animations of the video. Nothing about it
// runs in the player. Server side only.

import { ASSET_NAMES, type AssetName } from "./assets";
import { tagsOf } from "./markup";
import { meetOutline, SHAPE_TONES, SHAPE_TYPES, textFits, type ShapeTone, type ShapeType } from "./shapes";

// ---- reading the block --------------------------------------------------------------------------------------------------------------------

type Block = { attrs: Record<string, string>; inner: string; start: number; end: number };

export function layoutBlocks(html: string): Block[] {
  const out: Block[] = [];
  for (const m of html.matchAll(/<layout\b((?:\s+[^\s=>/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*>([\s\S]*?)<\/layout\s*>/gi)) {
    out.push({ attrs: tagsOf(`<layout${m[1]}>`)[0]?.attrs ?? {}, inner: m[2], start: m.index!, end: m.index! + m[0].length });
  }
  return out;
}

/** A slide with its unresolved layouts taken out (a layout that was never placed draws nothing rather than raw text). */
export const dropLayouts = (html: string): string => html.replace(/<layout\b[\s\S]*?<\/layout\s*>/gi, "");

export const MOMENT = /^(?:c(?:[0-9]|1[01])|\d+(?:\.\d+)?s)$/;
const LIMITS = { nodes: 24, links: 48 };

export type Node = { id: string; text: string; sub: string; shape: ShapeType; asset?: AssetName; tone: ShapeTone; w: number; h: number; lines: string[]; attrs: Record<string, string> };
export type Link = { from: string; to: string; label: string; tone: ShapeTone; dashed: boolean; arrows: "to" | "both" | "none"; attrs: Record<string, string> };
export type Group = { label: string; tone: ShapeTone; members: string[] };
export type Parsed = { nodes: Node[]; links: Link[]; groups: Group[]; problems: string[] };

export const textW = (s: string, size: number, bold = false) => s.length * size * (bold ? 0.6 : 0.56);
export const toneOf = (v: string | undefined): ShapeTone => (SHAPE_TONES.includes(v as ShapeTone) ? (v as ShapeTone) : "neutral");

export const ICON_BOX = { w: 76, h: 56 };

function sizeNode(n: Node, compact = false): void {
  sizeNodeFull(n);
  // compact: the boxes a little narrower (never narrower than their text), for a diagram that would not otherwise fit
  if (compact && !(n.attrs.w && n.attrs.h)) {
    const longest = Math.max(0, ...n.lines.map((l) => textW(l, 24, true)), n.sub ? textW(n.sub, 20) : 0);
    n.w = Math.max(Math.ceil(n.w * 0.86), Math.ceil(longest + 36));
  }
}

function sizeNodeFull(n: Node): void {
  const longest = Math.max(0, ...n.lines.map((l) => textW(l, 24, true)), n.sub ? textW(n.sub, 20) : 0);
  const text = n.lines.length * 30 + (n.sub ? 26 : 0);
  if (n.attrs.w && n.attrs.h && +n.attrs.w > 0 && +n.attrs.h > 0) {
    n.w = +n.attrs.w;
    n.h = +n.attrs.h;
    return;
  }
  if (n.asset) {
    n.w = Math.ceil(Math.max(150, longest + 44));
    n.h = 14 + ICON_BOX.h + 8 + text + 16;
    return;
  }
  switch (n.shape) {
    case "diamond":
      n.w = Math.ceil(Math.max(200, longest * 1.75 + 40));
      n.h = Math.ceil(Math.max(112, text * 1.9 + 30));
      return;
    case "circle":
    case "ring":
    case "burst":
    case "star":
      n.w = n.h = Math.ceil(Math.max(104, longest + 44, text + 56));
      return;
    case "cylinder":
      n.w = Math.ceil(Math.max(150, longest + 44));
      n.h = Math.ceil(text + 66);
      return;
    case "hexagon":
      n.w = Math.ceil(Math.max(160, longest + 90));
      n.h = Math.ceil(Math.max(86, text + 44));
      return;
    case "queue":
      n.w = Math.ceil(Math.max(180, longest + 140));
      n.h = Math.ceil(Math.max(72, text + 40));
      return;
    case "pill":
      n.w = Math.ceil(Math.max(160, longest + 70));
      n.h = Math.ceil(Math.max(72, text + 40));
      return;
    default: {
      n.w = Math.ceil(Math.max(150, longest + 48));
      n.h = Math.ceil(Math.max(70, text + 40));
    }
  }
  // grow until the label fits the shape (a shape's writing area is smaller than its box)
  for (let i = 0; i < 12 && !textFits({ type: n.shape, text: n.lines.join("|"), sub: n.sub, style: `width:${n.w}px;height:${n.h}px` }); i++) {
    n.w += 14;
    n.h += 6;
  }
}

export function parseLayout(attrs: Record<string, string>, inner: string, compact = false): Parsed {
  void attrs;
  const tags = tagsOf(inner);
  const nodes: Node[] = [];
  const seen = new Set<string>();
  // Nothing here is refused: a shape that does not exist is a rounded box, an asset that does not exist is left out, a link to a node that is not
  // there is dropped, and a diagram with more boxes than anyone can read keeps the first ones.
  for (const t of tags.filter((x) => x.name === "node")) {
    const a = t.attrs;
    if (!a.id || !/^[a-z][\w-]{0,30}$/i.test(a.id) || seen.has(a.id) || nodes.length >= LIMITS.nodes) continue;
    seen.add(a.id);
    const shape = (a.shape ?? a.type ?? "rounded") as ShapeType;
    const text = a.text ?? a.label ?? a.id;
    const n: Node = {
      id: a.id,
      text,
      sub: a.sub ?? "",
      shape: SHAPE_TYPES.includes(shape) ? shape : "rounded",
      asset: ASSET_NAMES.includes(a.asset as AssetName) ? (a.asset as AssetName) : undefined,
      tone: toneOf(a.tone),
      w: 0,
      h: 0,
      lines: text.split("|").map((l) => l.trim()).filter(Boolean),
      attrs: a,
    };
    sizeNode(n, compact);
    nodes.push(n);
  }
  const ids = new Set(nodes.map((n) => n.id));
  const links: Link[] = tags
    .filter((x) => x.name === "link" && ids.has(x.attrs.from ?? "") && ids.has(x.attrs.to ?? ""))
    .slice(0, LIMITS.links)
    .map((t) => ({ from: t.attrs.from, to: t.attrs.to, label: t.attrs.label ?? "", tone: toneOf(t.attrs.tone), dashed: "dashed" in t.attrs, arrows: (t.attrs.arrows === "none" ? "none" : t.attrs.arrows === "both" ? "both" : "to") as Link["arrows"], attrs: t.attrs }));
  const groups: Group[] = [];
  const owned = new Set<string>();
  for (const t of tags.filter((x) => x.name === "group")) {
    const members = (t.attrs.contains ?? "").split(",").map((s) => s.trim()).filter((m) => ids.has(m) && !owned.has(m));
    members.forEach((m) => owned.add(m));
    if (members.length) groups.push({ label: t.attrs.label ?? "", tone: toneOf(t.attrs.tone), members });
  }
  return { nodes, links, groups, problems: [] };
}

