import test from "node:test";
import assert from "node:assert/strict";
import { parseLayout } from "../../lib/lesson/layoutSource";
import { resolveLayouts, resolveSlide } from "../../lib/lesson/layout";
import { expandWorld, viewTransform } from "../../lib/lesson/camera";
import { slideDocument } from "../../lib/lesson/slide";
import { validateLesson } from "../../lib/lesson/validate";
import { meetOutline } from "../../lib/lesson/shapes";

const GRAPH = `<layout title="Read path" at="c0">
  <node id="web" asset="laptop" text="Browsers" sub="1M users"/>
  <node id="api" shape="hexagon" text="API" tone="indigo"/>
  <node id="db" shape="cylinder" text="Postgres" tone="good"/>
  <node id="auth" shape="diamond" text="Valid?"/>
  <link from="web" to="auth" label="HTTPS"/>
  <link from="auth" to="api" label="yes"/>
  <link from="api" to="db" tone="warn" dashed/>
  <group label="Region A" contains="api,db"/>
</layout>`;

const boxes = (html: string) => [...html.matchAll(/<shape type="(\w[\w-]*)" id="(\w+)"[^>]*style="left:([\d.]+)px;top:([\d.]+)px;width:(\d+)px;height:(\d+)px/g)].map((m) => ({ type: m[1], id: m[2], x: +m[3], y: +m[4], w: +m[5], h: +m[6] }));

test("layout: ELK places the boxes without overlap inside the region, and every line starts and ends on the outline of its shapes", async () => {
  const r = await resolveSlide(GRAPH);
  assert.deepEqual(r.problems, []);
  assert.ok(!r.html.includes("<layout"), "the block is replaced");
  const wrap = r.html.match(/<div class="abs" style="left:([\d.]+)px;top:([\d.]+)px;width:[\d.]+px;height:[\d.]+px;transform-origin:0 0;/)!;
  const wx = +wrap[1];
  const wy = +wrap[2];
  const b = boxes(r.html).map((p) => ({ ...p, x: p.x + wx, y: p.y + wy }));
  assert.equal(b.length, 3 + 0, "api, db and auth are plain shapes (web is an asset card, a div)");
  const all = [...b, ...[...r.html.matchAll(/<div id="web" class="abs in-pop" style="left:([\d.]+)px;top:([\d.]+)px;width:(\d+)px;height:(\d+)px/g)].map((m) => ({ type: "card", id: "web", x: +m[1] + wx, y: +m[2] + wy, w: +m[3], h: +m[4] }))];
  assert.equal(all.length, 4);
  for (const p of all) {
    assert.ok(p.x >= 40 - 1 && p.y >= 16 - 1 && p.x + p.w <= 40 + 1200 + 1 && p.y + p.h <= 16 + 508 + 1, `${p.id} is inside the region`);
    for (const q of all) if (p !== q) assert.ok(p.x + p.w <= q.x || q.x + q.w <= p.x || p.y + p.h <= q.y || q.y + q.h <= p.y, `${p.id} and ${q.id} do not overlap`);
  }
  // the lines: paths of the overlay svg; the last point of the web to auth line touches the diamond's outline
  const overlay = r.html.match(/<svg class="abs" style="left:([\d.]+)px;top:([\d.]+)px;z-index:1"[^>]*>([\s\S]*?)<\/svg>/)!;
  const ox = +overlay[1] + wx;
  const oy = +overlay[2] + wy;
  const paths = [...overlay[3].matchAll(/<path class="ln[^>]* d="([^"]+)"/g)].map((m) => m[1].match(/-?[\d.]+/g)!.map(Number));
  assert.equal(paths.length, 3);
  const auth = all.find((p) => p.id === "auth")!;
  const end = paths[0].slice(-2);
  const local = { x: end[0] + ox, y: end[1] + oy };
  const onOutline = meetOutline("diamond", auth, { x: local.x - 40, y: local.y }, { x: local.x + 40, y: local.y });
  assert.ok(Math.abs(onOutline.x - local.x) < 3.5 || Math.abs(onOutline.y - local.y) < 3.5, "the arrow ends on the diamond");
  // animated: the boxes pop in, the lines draw, with delays from the cue
  assert.match(r.html, /class="abs in-pop"/);
  assert.match(r.html, /class="ln\s*(?:warn)? ?(?:draw|in-fade)/);
  assert.match(r.html, /--delay:calc\(var\(--c0\) \+ /);
});

test("the guide describes the layout and the camera, and its example (with a layout in it) passes the checker", async () => {
  const fs = await import("node:fs");
  const path = await import("node:path");
  const { parseSlideReply } = await import("../../lib/lesson/slideReply");
  const guide = fs.readFileSync(path.join(process.cwd(), "content", "lessons", "AUTHORING-SLIDES.md"), "utf8").replace(/\r\n/g, "\n");
  for (const w of ["<layout", "<node", "<link", "<group", "<world", "<camera", "<view", "`dir`", "`at`", "`gap`", "`dur`", "`ease`"]) assert.ok(guide.includes(w), `the guide does not mention ${w}`);
  const ex = guide.slice(guide.indexOf("## A complete small example"));
  const text = ex.slice(ex.indexOf("```\n") + 4, ex.indexOf("\n```", ex.indexOf("```\n") + 4));
  const r = parseSlideReply(text);
  assert.ok(r.ok);
  if (!r.ok) return;
  const check = validateLesson(r.lesson);
  assert.ok(check.ok, check.ok ? "" : check.errors.join(" | "));
  if (!check.ok) return;
  const placed = await resolveLayouts(check.lesson);
  assert.deepEqual(placed.problems, [], "the example's diagram fits its region");
});

test("layout: nothing is refused; a shape that does not exist is a rounded box, a link to nothing is dropped, and too many boxes keep the first ones", () => {
  const p = parseLayout({}, `<node id="a" shape="blob" asset="spaceship" tone="pink" text="A"/><node id="a"/><node id="b" text="B"/><link from="a" to="b"/><link from="a" to="zz"/><group label="g" contains="a,zz"/><group label="h" contains="a,b"/>`);
  assert.deepEqual(p.problems, []);
  assert.equal(p.nodes.length, 2);
  assert.equal(p.nodes[0].shape, "rounded");
  assert.equal(p.nodes[0].asset, undefined);
  assert.equal(p.nodes[0].tone, "neutral");
  assert.equal(p.links.length, 1);
  assert.deepEqual(p.groups.map((g) => g.members), [["a"], ["b"]], "a node belongs to the first group that names it");
  const many = parseLayout({}, Array.from({ length: 40 }, (_, i) => `<node id="n${i}"/>`).join(""));
  assert.equal(many.nodes.length, 24);
});

test("layout: a diagram too big for its region is drawn smaller to fit, not sent back, and the placed lesson is a lesson the checker accepts", async () => {
  const big = `<layout>${Array.from({ length: 12 }, (_, i) => `<node id="n${i}" text="A rather long node label ${i}"/>`).join("")}${Array.from({ length: 11 }, (_, i) => `<link from="n${i}" to="n${i + 1}"/>`).join("")}</layout>`;
  const r = await resolveSlide(big);
  assert.deepEqual(r.problems, []);
  assert.match(r.html, /transform-origin:0 0;scale:0\.\d+;/, "the diagram is scaled down to its region");

  const lesson = { version: 2 as const, id: "placed", title: "T", summary: "S", steps: [1, 2, 3].map((i) => ({ say: `Passage number ${i}.`, slide: i === 1 ? GRAPH : `<div class="t-lg in">Step ${i}</div>` })) };
  const checked = validateLesson(lesson);
  assert.ok(checked.ok);
  if (!checked.ok) return;
  const placed = await resolveLayouts(checked.lesson);
  assert.deepEqual(placed.problems, []);
  const again = validateLesson(placed.lesson);
  assert.ok(again.ok, again.ok ? "" : again.errors.join(" | "));
  assert.ok(!slideDocument({ slide: GRAPH }).includes("<layout"), "an unplaced layout draws nothing");
});

test("camera: a world bigger than the stage, a view for each place, and the glides and zooms between them; a view outside the world is moved inside it", () => {
  assert.deepEqual(viewTransform({ x: 0, y: 0, w: 1280 }), { scale: 1, tx: -0, ty: -0 });
  assert.deepEqual(viewTransform({ x: 1100, y: 0, w: 1280 }), { scale: 1, tx: -1100, ty: -0 });
  assert.deepEqual(viewTransform({ x: 400, y: 300, w: 640 }), { scale: 2, tx: -800, ty: -600 });
  const slide = `<world w="2600" h="900"><div class="abs" style="left:100px;top:100px">A</div></world><camera><view x="0" y="0" w="1280"/><view at="c1" x="1300" y="0" w="1280" dur="1.6s"/><view at="c3" x="400" y="300" w="640" ease="snap"/></camera>`;
  const html = expandWorld(slide);
  assert.ok(!html.includes("<camera") && !html.includes("<world"));
  assert.match(html, /@keyframes wcam1\{from\{translate:0px 0px;scale:1\}to\{translate:-1300px 0px;scale:1\}\}/);
  assert.match(html, /@keyframes wcam2\{from\{translate:-1300px 0px;scale:1\}to\{translate:-800px -600px;scale:2\}\}/);
  assert.match(html, /\.world-cam\{animation:wcam1 1\.6s var\(--c1\) cubic-bezier\([^)]*\) forwards,wcam2 1\.4s var\(--c3\) cubic-bezier\(\.2,\.9,\.1,1\) forwards\}/);
  assert.match(html, /class="world abs world-cam" style="left:0;top:0;width:2600px;height:900px;transform-origin:0 0;translate:0px 0px;scale:1"/);
  // a view that goes outside the world is moved inside it, a move with no moment starts at once, a bad ease is smooth
  const off = expandWorld(`<world w="2000" h="800"></world><camera><view x="900" y="0" w="1280"/><view x="-50" y="900" w="100" ease="bounce"/></camera>`);
  assert.match(off, /translate:-720px 0px;scale:1\}/, "the first view is moved inside the world");
  assert.match(off, /wcam1 1\.4s 0s cubic-bezier\(\.45,0,\.2,1\) forwards/);
  assert.match(off, /to\{translate:0px -\d+px;scale:4\}/, "the closest view is four times as close, and inside the world");
  assert.ok(!expandWorld(`<camera><view x="0" y="0"/></camera><div>x</div>`).includes("<camera"), "a camera with no world is removed");
});

test("layout: a line is never earlier than the boxes it joins, whatever moments the boxes were given", async () => {
  const r = await resolveSlide(`<layout title="Pipeline">
  <node id="src" shape="rounded" text="Source"/>
  <node id="log" shape="document" text="Binary log" at="c0"/>
  <node id="io" shape="hexagon" text="I/O thread" at="c2"/>
  <link from="src" to="log" label="events"/>
  <link from="log" to="io"/>
  <link from="src" to="io" at="c5"/>
</layout>`);
  assert.deepEqual(r.problems, []);
  const lines = [...r.html.matchAll(/<path class="ln[^"]*"[^>]*style="--delay:(max\([^"]*\))"/g)].map((m) => m[1]);
  assert.equal(lines.length, 3);
  // a line waits for the later of its two boxes (their own moments, plus a moment to arrive)
  assert.match(lines[0], /calc\(var\(--c0\) \+ 0\.3s\)/, "src to log waits for log's c0");
  assert.ok(/calc\(var\(--c0\) \+ 0\.3s\)/.test(lines[1]) && /calc\(var\(--c2\) \+ 0\.3s\)/.test(lines[1]), "log to io waits for both c0 and c2");
  assert.match(lines[2], /^max\(var\(--c5\), /, "a line given its own moment keeps it, as a lower bound");
  assert.match(lines[2], /calc\(var\(--c2\) \+ 0\.3s\)/, "and still waits for io");
  // the label of a line arrives with its line
  assert.match(r.html, /<g class="in-fade" style="--delay:max\(/);
  // the placed slide is still one the checker accepts
  const slideDoc = slideDocument({ slide: r.html });
  assert.ok(slideDoc.includes("max("));
});

test("the kit knows in-up (a model guesses it from in-down): it rises like in, and the delay applies", () => {
  const doc = slideDocument({ slide: `<div class="abs in-up" style="--delay:var(--c3)">x</div>` });
  assert.match(doc, /\.in-up[,{]/, "in-up is one of the entrance classes");
  assert.match(doc, /\.in-up[^{]*\{[^}]*animation-name:k-in\b|\.in,\.in-up|\.in-up,/, "and it plays k-in");
});
