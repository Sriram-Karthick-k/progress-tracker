import { ROUTES, connect, pathOf, type Pt, type Route } from "@/lib/lesson/connect";

// Draws the connectors of a slide from where its boxes really are (the geometry is in lib/lesson/connect.ts), and sets the lengths
// the `draw` animation needs. Runs once the slide's page has loaded and again when its fonts have, because a box that sizes itself to its
// text changes size when the font arrives. The page is measured with every animation at its end, so a box that is still arriving
// (scaled, shifted) is measured where it will be, not where it is.
//
// It also makes every line wait for the shapes it joins: a line (class `ln`) never starts before the shapes at its two ends have
// appeared (see waitForShapes), whatever delay the slide gave it.
//
//   <path data-from="a" data-to="b" data-route="straight|curve|elbow" data-gap="6" class="ln draw" marker-end="url(#ah)"/>
//   <div data-mid="the connector's id"> a label, centred on the connector's middle   </div>
//   <div class="travel" data-along="the connector's id"> a packet that follows the connector </div>

const END = 600_000; // ms: every animation that ends has ended
/** How long after its two shapes are there a line starts, in seconds: the time a shape takes to pop in. */
const AFTER = 0.3;
/** How far from a shape's edge the end of a line may be and still be joined to it, in pixels. */
const NEAR = 10;

export function connectSlide(doc: Document): void {
  const stage = doc.getElementById("stage");
  if (!stage) return;
  for (const a of doc.getAnimations()) {
    a.pause();
    a.currentTime = END;
  }
  // a slide with a camera is measured with the camera still, so everything is where it sits in the world
  const still = doc.createElement("style");
  still.textContent = ".world{animation:none!important;translate:none!important;scale:none!important}";
  doc.head.appendChild(still);
  const origin = stage.getBoundingClientRect();
  const found = new Map<string, { route: Route; pts: Pt[]; mid: Pt }>();

  doc.querySelectorAll<SVGPathElement>("path[data-from][data-to]").forEach((el) => {
    const a = doc.getElementById(el.getAttribute("data-from") ?? "");
    const b = doc.getElementById(el.getAttribute("data-to") ?? "");
    if (!a || !b) return;
    const ra = a.getBoundingClientRect();
    const rb = b.getBoundingClientRect();
    const asked = el.getAttribute("data-route") as Route | null;
    const gap = parseFloat(el.getAttribute("data-gap") ?? "");
    const c = connect({ x: ra.left, y: ra.top, w: ra.width, h: ra.height }, { x: rb.left, y: rb.top, w: rb.width, h: rb.height }, asked && ROUTES.includes(asked) ? asked : "straight", Number.isFinite(gap) ? gap : 6);
    if (!c) return;
    // the path's own coordinates: whatever the svg's size, viewBox or transform
    const ctm = el.getScreenCTM();
    if (!ctm) return;
    const inv = ctm.inverse();
    const local = (p: Pt): Pt => {
      const q = new DOMPoint(p.x, p.y).matrixTransform(inv);
      return { x: q.x, y: q.y };
    };
    el.setAttribute("d", pathOf(c.route, c.pts.map(local)));
    if (el.id) found.set(el.id, c);
  });

  const inStage = (p: Pt): Pt => ({ x: p.x - origin.left, y: p.y - origin.top });
  doc.querySelectorAll<HTMLElement>("[data-mid]").forEach((el) => {
    const c = found.get(el.getAttribute("data-mid") ?? "");
    if (!c) return;
    const m = inStage(c.mid);
    el.style.position = "absolute";
    el.style.left = `${m.x - el.offsetWidth / 2}px`;
    el.style.top = `${m.y - el.offsetHeight / 2}px`;
  });
  doc.querySelectorAll<HTMLElement>("[data-along]").forEach((el) => {
    const c = found.get(el.getAttribute("data-along") ?? "");
    if (c) el.style.setProperty("offset-path", `path('${pathOf(c.route, c.pts.map(inStage))}')`);
  });

  waitForShapes(doc, stage);

  still.remove();

  // a line draws itself over its own length, so it keeps pace with the time it is given
  doc.querySelectorAll<SVGGeometryElement>(".draw").forEach((el) => {
    if (typeof el.getTotalLength === "function") el.style.setProperty("--len", String(Math.ceil(el.getTotalLength()) + 2));
  });
}

/**
 * No line starts before the shapes at both of its ends have appeared. A line is joined to the shapes its two ends touch (the smallest
 * animated box around each end, found from where everything really is), and its delay becomes the later of its own and the time of those
 * shapes plus a moment. The new delay is an expression made of the shapes' own `--delay` text, not a number: the times of the narration
 * (`--c0`, `--c1` …) are set after the slide has loaded and can change, and the expression follows them. Run again, it starts again
 * from the delay the line was first given (`data-delay0`), so it never builds up. The labels that fade in with a line move with it.
 * Measured with every animation at its end and the camera still, like the connectors.
 */
function waitForShapes(doc: Document, stage: HTMLElement): void {
  const isLine = (el: Element) => el.matches("path.ln, line.ln, polyline.ln");
  const lines = Array.from(doc.querySelectorAll<SVGGeometryElement>("path.ln, line.ln, polyline.ln")).filter((el) => el.getAnimations().length > 0);
  if (!lines.length) return;

  type Shape = { el: Element; r: DOMRect };
  const shapes: Shape[] = [];
  stage.querySelectorAll("*").forEach((el) => {
    if (isLine(el) || (el.parentElement && el.parentElement.closest("svg")) || el.getAnimations().length === 0) return;
    const r = el.getBoundingClientRect();
    if (r.width > 20 && r.height > 20) shapes.push({ el, r });
  });
  const ownerOf = (p: Pt): Shape | null => {
    let best: Shape | null = null;
    for (const s of shapes) {
      if (p.x < s.r.left - NEAR || p.x > s.r.right + NEAR || p.y < s.r.top - NEAR || p.y > s.r.bottom + NEAR) continue;
      if (!best || s.r.width * s.r.height < best.r.width * best.r.height) best = s;
    }
    return best;
  };
  /** The shape's own delay as text (`var(--c1)`, `.2s`, `calc(...)`), or null when it cannot be told. */
  const delayText = (el: Element): string | null => {
    const first = (el as HTMLElement).dataset?.delay0 ?? (el as HTMLElement).style?.getPropertyValue("--delay").trim();
    if (first) return first;
    const a = el.getAnimations()[0];
    const ms = a ? Number(a.effect?.getComputedTiming().delay ?? 0) : 0;
    return ms > 0 ? `${+(ms / 1000).toFixed(3)}s` : null;
  };
  const endsOf = (el: SVGGeometryElement): Pt[] | null => {
    if (typeof el.getTotalLength !== "function") return null;
    const len = el.getTotalLength();
    const ctm = el.getScreenCTM();
    if (!len || !ctm) return null;
    return [0, len].map((l) => {
      const p = el.getPointAtLength(l);
      const q = new DOMPoint(p.x, p.y).matrixTransform(ctm);
      return { x: q.x, y: q.y };
    });
  };

  for (const line of lines) {
    const ends = endsOf(line);
    if (!ends) continue;
    // the shapes at the two ends (a shape that appears with no delay of its own puts no limit on the line)
    const waits = ends.flatMap((p) => {
      const owner = ownerOf(p);
      const text = owner ? delayText(owner.el) : null;
      return text ? [text] : [];
    });
    if (!waits.length) continue;
    const own = line.dataset.delay0 ?? (line.style.getPropertyValue("--delay").trim() || "0s");
    line.dataset.delay0 = own;
    const next = `max(${[own, ...waits.map((w) => `calc(${w} + ${AFTER}s)`)].join(", ")})`;
    line.style.setProperty("--delay", next);
    // the labels of the line fade in with it (same svg, same delay as the line was given)
    line.ownerSVGElement?.querySelectorAll<SVGElement>(".in-fade").forEach((label) => {
      if (isLine(label)) return;
      const had = label.dataset.delay0 ?? label.style.getPropertyValue("--delay").trim();
      if (had !== own) return;
      label.dataset.delay0 = own;
      label.style.setProperty("--delay", next);
    });
  }
}
