// The shapes of the lesson videos: every common shape a diagram needs, drawn to the size a slide asks for and with a label inside, as one tag:
// `<shape type="hexagon" text="Service" tone="indigo" style="left:80px;top:120px;width:220px;height:120px"></shape>`.
// A shape is a solid fill with an outline (never see-through, so a line behind it does not show through its text), in a tone of the video's
// palette or in a colour of the slide's own. It has an `id` like any element, so a connector can join it. Pure.

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export const SHAPE_TYPES = [
  // basic
  "rect", "rounded", "pill", "square", "circle", "ellipse", "ring", "semicircle",
  // polygons
  "triangle", "triangle-down", "diamond", "pentagon", "hexagon", "octagon", "trapezoid", "parallelogram", "star", "burst", "cross", "chevron",
  // arrows
  "arrow-right", "arrow-left", "arrow-up", "arrow-down", "arrow-both",
  // containers and documents
  "cylinder", "cylinder-h", "cube", "document", "note", "folder", "tag", "ticket", "stack", "queue", "banner",
  // callouts and groupings
  "callout", "callout-right", "cloud", "shield", "brace-left", "brace-right", "bracket-left", "bracket-right",
] as const;
export type ShapeType = (typeof SHAPE_TYPES)[number];

export const SHAPE_TONES = ["neutral", "indigo", "good", "warn", "bad", "cyan"] as const;
export type ShapeTone = (typeof SHAPE_TONES)[number];
const FILL: Record<ShapeTone, string> = { neutral: "#1a2338", indigo: "#272d62", good: "#0e423e", warn: "#4e3b1d", bad: "#4e2034", cyan: "#0b4255" };
const LINE: Record<ShapeTone, string> = { neutral: "#94a3b8", indigo: "#818cf8", good: "#34d399", warn: "#fbbf24", bad: "#fb7185", cyan: "#22d3ee" };

/** The proportions a shape has when the slide gives only its width. */
const ASPECT: Partial<Record<ShapeType, number>> = {
  square: 1, circle: 1, ring: 1, star: 1, burst: 1, cross: 1, pentagon: 0.95, hexagon: 0.86, octagon: 1, diamond: 0.7, triangle: 0.9, "triangle-down": 0.9,
  "arrow-right": 0.5, "arrow-left": 0.5, "arrow-up": 1.4, "arrow-down": 1.4, "arrow-both": 0.5, cylinder: 0.8, "cylinder-h": 0.6, cube: 0.8, shield: 1.1, semicircle: 0.55,
  "brace-left": 2.4, "brace-right": 2.4, "bracket-left": 2.4, "bracket-right": 2.4, stack: 0.7, folder: 0.7, cloud: 0.6, pill: 0.4, queue: 0.4, ticket: 0.5, banner: 0.4,
};

type Geometry = {
  /** The shape's markup, in the slide's own pixels; `sh` parts are filled and outlined, `shl` parts are lines only, `shi` is a light inner touch. */
  body: string;
  /** The box the label is centred in (defaults to the middle of the shape). */
  text?: { cx: number; cy: number; w: number };
  /** The label is not drawn (a brace or a bracket). */
  noText?: boolean;
};

const P = 3; // the outline is drawn this far inside the edge, so it is never cut
const f = (v: number) => +v.toFixed(1);
const poly = (pts: [number, number][], cls = "sh") => `<path class="${cls}" d="M ${pts.map(([x, y]) => `${f(x)} ${f(y)}`).join(" L ")} Z"/>`;
const regular = (n: number, w: number, h: number, start = -90) =>
  Array.from({ length: n }, (_, i) => {
    const a = ((start + (360 / n) * i) * Math.PI) / 180;
    return [w / 2 + ((w / 2 - P) * Math.cos(a)), h / 2 + ((h / 2 - P) * Math.sin(a))] as [number, number];
  });
const starPts = (n: number, w: number, h: number, inner: number) =>
  Array.from({ length: n * 2 }, (_, i) => {
    const a = ((-90 + (180 / n) * i) * Math.PI) / 180;
    const k = i % 2 === 0 ? 1 : inner;
    return [w / 2 + (w / 2 - P) * k * Math.cos(a), h / 2 + (h / 2 - P) * k * Math.sin(a)] as [number, number];
  });

const GEOMETRY: Record<ShapeType, (w: number, h: number) => Geometry> = {
  rect: (w, h) => ({ body: `<rect class="sh" x="${P}" y="${P}" width="${w - 2 * P}" height="${h - 2 * P}"/>` }),
  rounded: (w, h) => ({ body: `<rect class="sh" x="${P}" y="${P}" width="${w - 2 * P}" height="${h - 2 * P}" rx="${f(Math.min(18, h / 4))}"/>` }),
  pill: (w, h) => ({ body: `<rect class="sh" x="${P}" y="${P}" width="${w - 2 * P}" height="${h - 2 * P}" rx="${f((h - 2 * P) / 2)}"/>`, text: { cx: w / 2, cy: h / 2, w: w - Math.min(h, 80) * 0.6 } }),
  square: (w, h) => ({ body: `<rect class="sh" x="${P}" y="${P}" width="${w - 2 * P}" height="${h - 2 * P}" rx="${f(Math.min(14, h / 5))}"/>` }),
  circle: (w, h) => ({ body: `<ellipse class="sh" cx="${w / 2}" cy="${h / 2}" rx="${f(w / 2 - P)}" ry="${f(h / 2 - P)}"/>`, text: { cx: w / 2, cy: h / 2, w: w * 0.78 } }),
  ellipse: (w, h) => ({ body: `<ellipse class="sh" cx="${w / 2}" cy="${h / 2}" rx="${f(w / 2 - P)}" ry="${f(h / 2 - P)}"/>`, text: { cx: w / 2, cy: h / 2, w: w * 0.78 } }),
  ring: (w, h) => {
    const rx = w / 2 - P;
    const ry = h / 2 - P;
    return { body: `<path class="sh" fill-rule="evenodd" d="M ${P} ${h / 2} a ${f(rx)} ${f(ry)} 0 1 0 ${f(2 * rx)} 0 a ${f(rx)} ${f(ry)} 0 1 0 ${f(-2 * rx)} 0 Z M ${f(w / 2 - rx * 0.58)} ${h / 2} a ${f(rx * 0.58)} ${f(ry * 0.58)} 0 1 1 ${f(rx * 1.16)} 0 a ${f(rx * 0.58)} ${f(ry * 0.58)} 0 1 1 ${f(-rx * 1.16)} 0 Z"/>`, text: { cx: w / 2, cy: h / 2, w: rx * 0.9 } };
  },
  semicircle: (w, h) => ({ body: `<path class="sh" d="M ${P} ${h - P} A ${f(w / 2 - P)} ${f(h - 2 * P)} 0 0 1 ${w - P} ${h - P} Z"/>`, text: { cx: w / 2, cy: h * 0.7, w: w * 0.6 } }),
  triangle: (w, h) => ({ body: poly([[w / 2, P], [w - P, h - P], [P, h - P]]), text: { cx: w / 2, cy: h * 0.66, w: w * 0.5 } }),
  "triangle-down": (w, h) => ({ body: poly([[P, P], [w - P, P], [w / 2, h - P]]), text: { cx: w / 2, cy: h * 0.36, w: w * 0.5 } }),
  diamond: (w, h) => ({ body: poly([[w / 2, P], [w - P, h / 2], [w / 2, h - P], [P, h / 2]]), text: { cx: w / 2, cy: h / 2, w: w * 0.68 } }),
  pentagon: (w, h) => ({ body: poly(regular(5, w, h)), text: { cx: w / 2, cy: h * 0.54, w: w * 0.62 } }),
  hexagon: (w, h) => ({ body: poly([[w * 0.25, P], [w * 0.75, P], [w - P, h / 2], [w * 0.75, h - P], [w * 0.25, h - P], [P, h / 2]]), text: { cx: w / 2, cy: h / 2, w: w * 0.62 } }),
  octagon: (w, h) => {
    const c = Math.min(w, h) * 0.29;
    return { body: poly([[c, P], [w - c, P], [w - P, c], [w - P, h - c], [w - c, h - P], [c, h - P], [P, h - c], [P, c]]), text: { cx: w / 2, cy: h / 2, w: w * 0.72 } };
  },
  trapezoid: (w, h) => ({ body: poly([[w * 0.2, P], [w * 0.8, P], [w - P, h - P], [P, h - P]]), text: { cx: w / 2, cy: h / 2, w: w * 0.68 } }),
  parallelogram: (w, h) => ({ body: poly([[w * 0.2, P], [w - P, P], [w * 0.8, h - P], [P, h - P]]), text: { cx: w / 2, cy: h / 2, w: w * 0.62 } }),
  star: (w, h) => ({ body: poly(starPts(5, w, h, 0.42)), text: { cx: w / 2, cy: h * 0.55, w: w * 0.4 } }),
  burst: (w, h) => ({ body: poly(starPts(12, w, h, 0.78)), text: { cx: w / 2, cy: h / 2, w: w * 0.62 } }),
  cross: (w, h) => {
    const a = w * 0.34;
    const b = h * 0.34;
    return { body: poly([[a, P], [w - a, P], [w - a, b], [w - P, b], [w - P, h - b], [w - a, h - b], [w - a, h - P], [a, h - P], [a, h - b], [P, h - b], [P, b], [a, b]]), text: { cx: w / 2, cy: h / 2, w: w * 0.3 } };
  },
  chevron: (w, h) => ({ body: poly([[P, P], [w * 0.7, P], [w - P, h / 2], [w * 0.7, h - P], [P, h - P], [w * 0.3, h / 2]]), text: { cx: w * 0.5, cy: h / 2, w: w * 0.5 } }),
  "arrow-right": (w, h) => ({ body: poly([[P, h * 0.25], [w * 0.62, h * 0.25], [w * 0.62, P], [w - P, h / 2], [w * 0.62, h - P], [w * 0.62, h * 0.75], [P, h * 0.75]]), text: { cx: w * 0.4, cy: h / 2, w: w * 0.62 } }),
  "arrow-left": (w, h) => ({ body: poly([[w - P, h * 0.25], [w * 0.38, h * 0.25], [w * 0.38, P], [P, h / 2], [w * 0.38, h - P], [w * 0.38, h * 0.75], [w - P, h * 0.75]]), text: { cx: w * 0.6, cy: h / 2, w: w * 0.62 } }),
  "arrow-up": (w, h) => ({ body: poly([[w * 0.25, h - P], [w * 0.25, h * 0.4], [P, h * 0.4], [w / 2, P], [w - P, h * 0.4], [w * 0.75, h * 0.4], [w * 0.75, h - P]]), text: { cx: w / 2, cy: h * 0.68, w: w * 0.46 } }),
  "arrow-down": (w, h) => ({ body: poly([[w * 0.25, P], [w * 0.25, h * 0.6], [P, h * 0.6], [w / 2, h - P], [w - P, h * 0.6], [w * 0.75, h * 0.6], [w * 0.75, P]]), text: { cx: w / 2, cy: h * 0.32, w: w * 0.46 } }),
  "arrow-both": (w, h) => ({ body: poly([[P, h / 2], [w * 0.2, P], [w * 0.2, h * 0.25], [w * 0.8, h * 0.25], [w * 0.8, P], [w - P, h / 2], [w * 0.8, h - P], [w * 0.8, h * 0.75], [w * 0.2, h * 0.75], [w * 0.2, h - P]]), text: { cx: w / 2, cy: h / 2, w: w * 0.56 } }),
  cylinder: (w, h) => {
    const e = Math.min(16, h * 0.16);
    return {
      body: `<path class="sh" d="M ${P} ${e + P} V ${h - e - P} A ${f(w / 2 - P)} ${f(e)} 0 0 0 ${w - P} ${h - e - P} V ${e + P} A ${f(w / 2 - P)} ${f(e)} 0 0 0 ${P} ${e + P} Z"/><ellipse class="sh" cx="${w / 2}" cy="${e + P}" rx="${f(w / 2 - P)}" ry="${f(e)}"/><ellipse class="shi" cx="${w / 2}" cy="${e + P}" rx="${f(w / 2 - P)}" ry="${f(e)}"/>`,
      text: { cx: w / 2, cy: h / 2 + e * 0.8, w: w * 0.8 },
    };
  },
  "cylinder-h": (w, h) => {
    const e = Math.min(16, w * 0.12);
    return {
      body: `<path class="sh" d="M ${e + P} ${P} H ${w - e - P} A ${f(e)} ${f(h / 2 - P)} 0 0 1 ${w - e - P} ${h - P} H ${e + P} A ${f(e)} ${f(h / 2 - P)} 0 0 1 ${e + P} ${P} Z"/><ellipse class="sh" cx="${e + P}" cy="${h / 2}" rx="${f(e)}" ry="${f(h / 2 - P)}"/><ellipse class="shi" cx="${e + P}" cy="${h / 2}" rx="${f(e)}" ry="${f(h / 2 - P)}"/>`,
      text: { cx: w / 2 + e * 0.6, cy: h / 2, w: w * 0.7 },
    };
  },
  cube: (w, h) => {
    const d = Math.min(w, h) * 0.2;
    return {
      body: `${poly([[P, P + d], [P + d, P], [w - P, P], [w - P - d, P + d]])}${poly([[w - P - d, P + d], [w - P, P], [w - P, h - d - P], [w - P - d, h - P]])}<rect class="sh" x="${P}" y="${P + d}" width="${w - 2 * P - d}" height="${h - 2 * P - d}"/><path class="shi" d="M ${P} ${P + d} L ${P + d} ${P} H ${w - P} L ${w - P - d} ${P + d} Z"/>`,
      text: { cx: (w - d) / 2, cy: (h + d) / 2, w: (w - d) * 0.8 },
    };
  },
  document: (w, h) => ({ body: `<path class="sh" d="M ${P} ${P} H ${w - P} V ${h - 16} C ${w * 0.75} ${h - 30}, ${w * 0.6} ${h - 2}, ${w / 2} ${h - 14} S ${w * 0.25} ${h - 26}, ${P} ${h - 12} Z"/>`, text: { cx: w / 2, cy: h * 0.46, w: w * 0.8 } }),
  note: (w, h) => ({ body: `<path class="sh" d="M ${P} ${P} H ${w - 26} L ${w - P} 26 V ${h - P} H ${P} Z"/><path class="shl" stroke-width="2" d="M ${w - 26} ${P} V 26 H ${w - P}"/>`, text: { cx: w / 2 - 6, cy: h / 2 + 6, w: w * 0.78 } }),
  folder: (w, h) => ({ body: `<path class="sh" d="M ${P} ${h - P} V ${P + 10} Q ${P} ${P} ${P + 10} ${P} H ${w * 0.34} L ${w * 0.4} ${P + 16} H ${w - P - 10} Q ${w - P} ${P + 16} ${w - P} ${P + 26} V ${h - P} Z"/>`, text: { cx: w / 2, cy: h * 0.58, w: w * 0.8 } }),
  tag: (w, h) => ({ body: `${poly([[w * 0.2, P], [w - P, P], [w - P, h - P], [w * 0.2, h - P], [P, h / 2]])}<circle cx="${f(w * 0.2)}" cy="${h / 2}" r="${f(Math.min(8, h * 0.1))}" fill="#0b1224" stroke="none"/>`, text: { cx: w * 0.6, cy: h / 2, w: w * 0.66 } }),
  ticket: (w, h) => {
    const r = Math.min(14, h * 0.18);
    return { body: `<path class="sh" d="M ${P + 6} ${P} H ${w - P - 6} Q ${w - P - 6} ${P + r} ${w - P} ${P + r + 2} V ${h / 2 - r} A ${r} ${r} 0 0 0 ${w - P} ${h / 2 + r} V ${h - P - r - 2} Q ${w - P - 6} ${h - P - r} ${w - P - 6} ${h - P} H ${P + 6} Q ${P + 6} ${h - P - r} ${P} ${h - P - r - 2} V ${h / 2 + r} A ${r} ${r} 0 0 0 ${P} ${h / 2 - r} V ${P + r + 2} Q ${P + 6} ${P + r} ${P + 6} ${P} Z"/>`, text: { cx: w / 2, cy: h / 2, w: w * 0.76 } };
  },
  stack: (w, h) => {
    const o = Math.min(12, h * 0.12);
    const r = (k: number, cls: string) => `<rect class="${cls}" x="${P + (2 - k) * o}" y="${P + k * o}" width="${w - 2 * P - 2 * o}" height="${h - 2 * P - 2 * o}" rx="12"/>`;
    return { body: `${r(0, "sh")}${r(1, "sh")}${r(2, "sh")}`, text: { cx: w / 2, cy: h / 2 + o, w: (w - 2 * o) * 0.8 } };
  },
  queue: (w, h) => {
    const bh = Math.min(h * 0.42, 36);
    return {
      body: `<rect class="sh" x="${P}" y="${P}" width="${w - 2 * P}" height="${h - 2 * P}" rx="${f((h - 2 * P) / 2)}"/>${[0, 1, 2].map((i) => `<rect class="shi" x="${f(26 + i * 18)}" y="${f(h / 2 - bh / 2)}" width="9" height="${f(bh)}" rx="3" style="fill-opacity:.35"/>`).join("")}`,
      text: { cx: (w + 96) / 2, cy: h / 2, w: w - 130 },
    };
  },
  banner: (w, h) => ({ body: poly([[P, P], [w - P, P], [w * 0.94, h / 2], [w - P, h - P], [P, h - P], [w * 0.06, h / 2]]), text: { cx: w / 2, cy: h / 2, w: w * 0.78 } }),
  callout: (w, h) => {
    const b = h - 22;
    return { body: `<path class="sh" d="M ${P + 16} ${P} H ${w - P - 16} Q ${w - P} ${P} ${w - P} ${P + 16} V ${b - 16} Q ${w - P} ${b} ${w - P - 16} ${b} H ${P + 64} L ${P + 30} ${h - P} L ${P + 38} ${b} H ${P + 16} Q ${P} ${b} ${P} ${b - 16} V ${P + 16} Q ${P} ${P} ${P + 16} ${P} Z"/>`, text: { cx: w / 2, cy: b / 2, w: w * 0.84 } };
  },
  "callout-right": (w, h) => {
    const b = h - 22;
    return { body: `<path class="sh" d="M ${P + 16} ${P} H ${w - P - 16} Q ${w - P} ${P} ${w - P} ${P + 16} V ${b - 16} Q ${w - P} ${b} ${w - P - 16} ${b} H ${w - P - 38} L ${w - P - 30} ${h - P} L ${w - P - 64} ${b} H ${P + 16} Q ${P} ${b} ${P} ${b - 16} V ${P + 16} Q ${P} ${P} ${P + 16} ${P} Z"/>`, text: { cx: w / 2, cy: b / 2, w: w * 0.84 } };
  },
  cloud: (w, h) => ({ body: `<path class="sh" transform="translate(${P} ${P}) scale(${f((w - 2 * P) / 160)} ${f((h - 2 * P) / 90)})" d="M 30 82 a 24 24 0 0 1 -2 -48 a 32 32 0 0 1 62 -8 a 24 24 0 0 1 40 18 a 20 20 0 0 1 -6 38 z" vector-effect="non-scaling-stroke"/>`, text: { cx: w / 2, cy: h * 0.58, w: w * 0.7 } }),
  shield: (w, h) => ({ body: `<path class="sh" d="M ${w / 2} ${P} L ${w - P - 8} ${h * 0.14} V ${h * 0.5} C ${w - P - 8} ${h * 0.78}, ${w * 0.64} ${h * 0.92}, ${w / 2} ${h - P} C ${w * 0.36} ${h * 0.92}, ${P + 8} ${h * 0.78}, ${P + 8} ${h * 0.5} V ${h * 0.14} Z"/>`, text: { cx: w / 2, cy: h * 0.46, w: w * 0.58 } }),
  "brace-left": (w, h) => ({ body: `<path class="shl" d="M ${w - P} ${P} Q ${w * 0.5} ${P} ${w * 0.5} ${h * 0.2} V ${h * 0.4} Q ${w * 0.5} ${h / 2} ${P} ${h / 2} Q ${w * 0.5} ${h / 2} ${w * 0.5} ${h * 0.6} V ${h * 0.8} Q ${w * 0.5} ${h - P} ${w - P} ${h - P}"/>`, noText: true }),
  "brace-right": (w, h) => ({ body: `<path class="shl" d="M ${P} ${P} Q ${w * 0.5} ${P} ${w * 0.5} ${h * 0.2} V ${h * 0.4} Q ${w * 0.5} ${h / 2} ${w - P} ${h / 2} Q ${w * 0.5} ${h / 2} ${w * 0.5} ${h * 0.6} V ${h * 0.8} Q ${w * 0.5} ${h - P} ${P} ${h - P}"/>`, noText: true }),
  "bracket-left": (w, h) => ({ body: `<path class="shl" d="M ${w - P} ${P} H ${w * 0.4} V ${h - P} H ${w - P}"/>`, noText: true }),
  "bracket-right": (w, h) => ({ body: `<path class="shl" d="M ${P} ${P} H ${w * 0.6} V ${h - P} H ${P}"/>`, noText: true }),
};

export const SHAPE_LABEL = 24;
export const SHAPE_SUB = 20;

export type ShapeOpts = { type: ShapeType; text?: string; sub?: string; tone?: ShapeTone; color?: string; stroke?: string; size?: number; dashed?: boolean; outline?: boolean; id?: string; cls?: string; style?: string };

const COLOR = /^(#[0-9a-f]{3,8}|[a-z]{3,20}|rgba?\(\s*[\d.\s,%]+\)|var\(--[a-z-]+\))$/i;

/** The size a shape is drawn at: the width and height in the slide's `style` (px), and for a missing one the shape's own proportions. */
export function shapeSize(type: ShapeType, style = ""): { w: number; h: number } {
  const px = (name: string) => {
    const m = style.match(new RegExp(`(?:^|[;\\s])${name}\\s*:\\s*([0-9.]+)px`, "i"));
    return m ? +m[1] : undefined;
  };
  const w = px("width");
  const h = px("height");
  const a = ASPECT[type] ?? 0.6;
  if (w && h) return { w, h };
  if (w) return { w, h: Math.round(w * a) };
  if (h) return { w: Math.round(h / a), h };
  return { w: 180, h: Math.round(180 * a) };
}

/** The lines of a label: `|` starts a new line. */
export const linesOf = (text: string) => text.split("|").map((l) => l.trim()).filter(Boolean);

/** The SVG of one shape. */
export function shapeSvg(o: ShapeOpts): string {
  const { w, h } = shapeSize(o.type, o.style);
  const g = GEOMETRY[o.type](w, h);
  const tone: ShapeTone = SHAPE_TONES.includes(o.tone as ShapeTone) ? (o.tone as ShapeTone) : "neutral";
  const fill = o.outline ? "none" : o.color && COLOR.test(o.color.trim()) ? o.color.trim() : FILL[tone];
  const stroke = o.stroke && COLOR.test(o.stroke.trim()) ? o.stroke.trim() : LINE[tone];
  const lines = g.noText ? [] : linesOf(o.text ?? "");
  const sub = g.noText ? "" : (o.sub ?? "").trim();
  const want = Math.max(14, o.size ?? SHAPE_LABEL);
  const total = lines.length + (sub ? 0.9 : 0);
  const box = g.text ?? { cx: w / 2, cy: h / 2, w: w * 0.84 };
  // the label is made smaller (never below 16px) until it fits the shape
  const widest = Math.max(1, ...lines.map((l) => l.length));
  const size = Math.max(Math.min(want, 16), Math.min(want, Math.floor(box.w / (widest * 0.56)), Math.floor((h * 0.86) / (Math.max(1, lines.length + (sub ? 0.8 : 0)) * 1.22))));
  const lh = size * 1.22;
  let y = box.cy - ((total - 1) * lh) / 2 + size * 0.34;
  let text = "";
  lines.forEach((l) => {
    text += `<text x="${f(box.cx)}" y="${f(y)}" text-anchor="middle" font-size="${size}" font-weight="700">${esc(l)}</text>`;
    y += lh;
  });
  if (sub) text += `<text x="${f(box.cx)}" y="${f(y - lh * 0.1)}" text-anchor="middle" font-size="${SHAPE_SUB}" style="fill:#94a3b8">${esc(sub)}</text>`;
  const dash = o.dashed ? ' stroke-dasharray="10 8"' : "";
  const vars = `--fill:${fill};--stroke:${stroke}`;
  const klass = `shape shape-${o.type}${o.cls && /^[a-z][\w -]{0,60}$/i.test(o.cls) ? ` ${o.cls}` : ""}`;
  const style = `${vars}${o.style ? `;${o.style.replace(/"/g, "&quot;")}` : ""}`;
  return `<svg${o.id ? ` id="${o.id.replace(/[^\w-]/g, "")}"` : ""} class="${klass}" style="${style}" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg"${dash ? ` ` : ""}>${dash ? `<g${dash}>${g.body}</g>` : g.body}${text}</svg>`;
}

/** Whether the longest line of a label fits the shape's text box at its size: the checker's estimate (Inter is about 0.58 of its size per character, bold). */
export function textFits(o: Pick<ShapeOpts, "type" | "text" | "sub" | "size" | "style">): boolean {
  const { w, h } = shapeSize(o.type, o.style);
  const g = GEOMETRY[o.type](w, h);
  const box = g.text ?? { cx: w / 2, cy: h / 2, w: w * 0.84 };
  const size = Math.max(20, o.size ?? SHAPE_LABEL);
  const widest = Math.max(0, ...linesOf(o.text ?? "").map((l) => l.length * size * 0.55), (o.sub ?? "").length * SHAPE_SUB * 0.5);
  const lines = linesOf(o.text ?? "").length + (o.sub ? 1 : 0);
  return widest <= box.w && lines * size * 1.25 <= h * 0.9;
}

// ---- where a line meets a shape ---------------------------------------------------------------------------------------------------------
// A layout engine thinks of every shape as its bounding box. A line that ends on the box of a circle or a diamond stops short of the outline,
// so the layout moves each end along the line into the shape until it touches the real outline.

type Outline = { kind: "ellipse" } | { kind: "polygon"; pts: [number, number][] } | { kind: "rect" };

function outlineOf(type: ShapeType, w: number, h: number): Outline {
  const poly = (pts: [number, number][]): Outline => ({ kind: "polygon", pts });
  switch (type) {
    case "circle":
    case "ellipse":
    case "ring":
      return { kind: "ellipse" };
    case "diamond":
      return poly([[w / 2, 0], [w, h / 2], [w / 2, h], [0, h / 2]]);
    case "hexagon":
      return poly([[w * 0.25, 0], [w * 0.75, 0], [w, h / 2], [w * 0.75, h], [w * 0.25, h], [0, h / 2]]);
    case "octagon": {
      const c = Math.min(w, h) * 0.29;
      return poly([[c, 0], [w - c, 0], [w, c], [w, h - c], [w - c, h], [c, h], [0, h - c], [0, c]]);
    }
    case "triangle":
      return poly([[w / 2, 0], [w, h], [0, h]]);
    case "triangle-down":
      return poly([[0, 0], [w, 0], [w / 2, h]]);
    case "trapezoid":
      return poly([[w * 0.2, 0], [w * 0.8, 0], [w, h], [0, h]]);
    case "parallelogram":
      return poly([[w * 0.2, 0], [w, 0], [w * 0.8, h], [0, h]]);
    case "pentagon":
      return poly(regular(5, w, h));
    case "banner":
      return poly([[0, 0], [w, 0], [w * 0.94, h / 2], [w, h], [0, h], [w * 0.06, h / 2]]);
    default:
      return { kind: "rect" };
  }
}

/**
 * A line that arrives at `end` (on the edge of the shape's box, at `box`) from `from`: the point where it first meets the shape's outline,
 * moving from `end` towards the middle of the box along the line's own direction. Unchanged for a box-like shape.
 */
export function meetOutline(type: ShapeType, box: { x: number; y: number; w: number; h: number }, from: { x: number; y: number }, end: { x: number; y: number }): { x: number; y: number } {
  const o = outlineOf(type, box.w, box.h);
  if (o.kind === "rect") return end;
  // the line, in the shape's own coordinates
  const dx = end.x - from.x;
  const dy = end.y - from.y;
  const len = Math.hypot(dx, dy);
  if (len === 0) return end;
  const ux = dx / len;
  const uy = dy / len;
  const px = from.x - box.x;
  const py = from.y - box.y;
  // the first crossing of the outline along the ray from `from`
  let best = Infinity;
  if (o.kind === "ellipse") {
    const rx = box.w / 2;
    const ry = box.h / 2;
    const ox = px - rx;
    const oy = py - ry;
    const a = (ux * ux) / (rx * rx) + (uy * uy) / (ry * ry);
    const b = 2 * ((ox * ux) / (rx * rx) + (oy * uy) / (ry * ry));
    const c = (ox * ox) / (rx * rx) + (oy * oy) / (ry * ry) - 1;
    const disc = b * b - 4 * a * c;
    if (disc >= 0) {
      const t = (-b - Math.sqrt(disc)) / (2 * a);
      if (t > 0) best = t;
    }
  } else {
    for (let i = 0; i < o.pts.length; i++) {
      const [x1, y1] = o.pts[i];
      const [x2, y2] = o.pts[(i + 1) % o.pts.length];
      const ex = x2 - x1;
      const ey = y2 - y1;
      const den = ux * ey - uy * ex;
      if (Math.abs(den) < 1e-9) continue;
      const t = ((x1 - px) * ey - (y1 - py) * ex) / den;
      const s = ((x1 - px) * uy - (y1 - py) * ux) / den;
      if (t > 0 && s >= 0 && s <= 1 && t < best) best = t;
    }
  }
  if (!Number.isFinite(best)) return end;
  return { x: from.x + ux * best, y: from.y + uy * best };
}
