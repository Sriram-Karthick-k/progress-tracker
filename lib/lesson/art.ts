// The pictures of a slide, written as tags: `<asset name="server"></asset>` (coloured), `<icon name="server"></icon>` (outline) and
// `<shape type="hexagon" text="…"></shape>` (a drawn shape with a label). They are turned into inline SVG when the slide's page is built (so the thumbnail, the player and
// the checker's tests all see the same thing), and checked before that, so a typo comes back as a sentence naming the choices. Pure.

import { assetSvg, ASSET_NAMES, type AssetName } from "./assets";
import { iconSvg, ICON_NAMES, type IconName } from "./icons";
import { SHAPE_TYPES, shapeSvg, type ShapeTone, type ShapeType } from "./shapes";

const TAG = /<(icon|asset|shape)\b((?:\s+[^\s=>/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*\/?>(?:\s*<\/\1\s*>)?/gi;

function attrsOf(source: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  for (const a of source.matchAll(/([^\s=>/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) attrs[a[1].toLowerCase()] = a[2] ?? a[3] ?? a[4] ?? "";
  return attrs;
}

const CUSTOM_NAME = /^[a-z][a-z0-9-]{0,30}$/;

/** The lesson's own asset (a whole <svg> it wrote) with the slide's id, class, style and colours put on its root tag. */
function customSvg(svg: string, name: string, a: Record<string, string>): string {
  const colors = [a.color, a.color2, a.color3].map((c, i) => (c && /^(#[0-9a-f]{3,8}|[a-z]{3,20}|rgba?\(\s*[\d.\s,%]+\)|var\(--[a-z-]+\))$/i.test(c.trim()) ? `--c${i + 1}:${c.trim()}` : "")).filter(Boolean).join(";");
  const style = [colors, a.style?.replace(/"/g, "&quot;")].filter(Boolean).join(";");
  return svg.replace(/^\s*<svg\b([^>]*)>/i, (_m, attrs: string) => {
    const own = attrsOf(attrs);
    const cls = ["as", `as-${name}`, own.class ?? "", a.class ?? ""].filter(Boolean).join(" ");
    const rest = attrs.replace(/\s(class|style|id)\s*=\s*(?:"[^"]*"|'[^']*')/gi, "");
    return `<svg${a.id ? ` id="${a.id.replace(/[^\w-]/g, "")}"` : ""} class="${cls}"${style || own.style ? ` style="${[own.style, style].filter(Boolean).join(";")}"` : ""}${rest}>`;
  });
}

/** The slide with every `<icon>`, `<asset>` and `<shape>` replaced by its SVG. `custom` holds the assets the lesson drew itself. */
export function expandArt(html: string, custom: Record<string, string> = {}): string {
  return html.replace(TAG, (_all, tag: string, source: string) => {
    const a = attrsOf(source);
    if (tag.toLowerCase() === "shape") {
      // a type that is not a shape is drawn as a rounded box
      return shapeSvg({ type: SHAPE_TYPES.includes(a.type as ShapeType) ? (a.type as ShapeType) : "rounded", text: a.text, sub: a.sub, tone: a.tone as ShapeTone, color: a.color, stroke: a.stroke, size: a.size ? +a.size : undefined, dashed: "dashed" in a, outline: "outline" in a, id: a.id, cls: a.class, style: a.style });
    }
    if (tag.toLowerCase() === "asset") {
      if (a.name in custom && !ASSET_NAMES.includes(a.name as AssetName)) return customSvg(custom[a.name], a.name, a);
      if (!ASSET_NAMES.includes(a.name as AssetName)) return "";
      return assetSvg({ name: a.name as AssetName, color: a.color, color2: a.color2, color3: a.color3, id: a.id, cls: a.class, style: a.style });
    }
    if (tag.toLowerCase() === "icon") {
      return ICON_NAMES.includes(a.name as IconName) ? iconSvg(a.name as IconName, { id: a.id, cls: a.class, style: a.style }) : "";
    }
    return "";
  });
}
