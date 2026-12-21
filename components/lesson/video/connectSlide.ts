import { ROUTES, connect, pathOf, type Pt, type Route } from "@/lib/lesson/connect";

// Draws the connectors of a slide from where its boxes really are (the geometry is in lib/lesson/connect.ts), and sets the lengths
// the `draw` animation needs. Runs once the slide's page has loaded and again when its fonts have, because a box that sizes itself to its
// text changes size when the font arrives. The page is measured with every animation at its end, so a box that is still arriving
// (scaled, shifted) is measured where it will be, not where it is.
//
//   <path data-from="a" data-to="b" data-route="straight|curve|elbow" data-gap="6" class="ln draw" marker-end="url(#ah)"/>
//   <div data-mid="the connector's id"> a label, centred on the connector's middle   </div>
//   <div class="travel" data-along="the connector's id"> a packet that follows the connector </div>

const END = 600_000; // ms: every animation that ends has ended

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

  still.remove();

  // a line draws itself over its own length, so it keeps pace with the time it is given
  doc.querySelectorAll<SVGGeometryElement>(".draw").forEach((el) => {
    if (typeof el.getTotalLength === "function") el.style.setProperty("--len", String(Math.ceil(el.getTotalLength()) + 2));
  });
}
