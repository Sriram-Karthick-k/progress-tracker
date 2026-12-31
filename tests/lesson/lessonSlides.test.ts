import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { cueTimes, findPhrase, KIT_CSS, slideDocument, slideVars } from "../../lib/lesson/slide";
import { cleanMarkup, speakable } from "../../lib/lesson/clean";
import { isSlideReply, parseSlideReply } from "../../lib/lesson/slideReply";
import { serializeLesson } from "../../lib/lesson/serialize";
import { previewOf } from "../../lib/lesson/preview";
import { validateLesson } from "../../lib/lesson/validate";
import { readAnswer } from "../../lib/lesson/lessonGen";
import { isSlides } from "../../lib/lesson/types";
import { connect, pathOf } from "../../lib/lesson/connect";
import { expandArt } from "../../lib/lesson/art";
import { SHAPE_TYPES, shapeSize, shapeSvg } from "../../lib/lesson/shapes";
import { ASSET_NAMES, assetSvg } from "../../lib/lesson/assets";

const GOOD = `<div class="fill pad col center"><div class="t-lg in">Cache</div><svg width="400" height="100" viewBox="0 0 400 100"><path class="ln draw" d="M0 50 H400"/><text x="10" y="30" style="font-size:24px">hit</text></svg></div>`;

const step = (say: string, slide = GOOD, cues = "") => `@@ step\n@@ say\n${say}\n${cues ? `@@ cues\n${cues}\n` : ""}@@ slide\n${slide}\n`;
const reply = (steps = 3, extra = "") =>
  `Here is the lesson.\n@@ folder\nnone\n@@ id\ncache-lesson\n@@ title\nCaching\n@@ summary\nWhy a cache helps.\n@@ chips\nSystem design | Caching\n@@ recap\nOne point.\nTwo points.\n${extra}` +
  Array.from({ length: steps }, (_, i) => step(`The cache answers read number ${i + 1} without the database.`, GOOD, "the cache | the database")).join("");

test("cues: the first time each phrase is spoken, case and punctuation ignored, and the variables a slide's CSS gets", () => {
  const say = "A request reaches the Load Balancer, which picks a server.".split(" ");
  assert.equal(findPhrase(say, "load balancer"), 4);
  assert.equal(findPhrase(say, "picks a server"), 7);
  assert.equal(findPhrase(say, "the database"), -1);
  assert.equal(findPhrase(say, ""), -1);
  const words = say.map((text, i) => ({ text, t: 0.45 + i * 0.4 }));
  assert.deepEqual(cueTimes(words, ["request", "load balancer", "nowhere"]), [0.85, 2.05, null]);
  const v = slideVars([0.85, null], { lead: 0.45, speech: 3.6, dur: 4.7 });
  assert.equal(v["--c0"], "0.85s");
  assert.equal(v["--c1"], "0.45s", "a cue that was not found starts when the voice does");
  assert.equal(v["--c11"], "0.45s");
  assert.equal(v["--end"], "4.05s");
  assert.equal(v["--step"], "4.7s");
});

test("the reply format: sections in, a lesson out; a greeting and a code fence are ignored; mistakes are named", () => {
  assert.ok(isSlideReply(reply()));
  assert.ok(!isSlideReply('{"version":1}'));
  const r = parseSlideReply("```\n" + reply(3) + "```");
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.equal(r.folder, null);
  assert.equal(r.lesson.version, 2);
  assert.equal(r.lesson.id, "cache-lesson");
  assert.deepEqual(r.lesson.chips, ["System design", "Caching"]);
  assert.deepEqual(r.lesson.recap, ["One point.", "Two points."]);
  const steps = r.lesson.steps as { say: string; slide: string; cues?: string[] }[];
  assert.equal(steps.length, 3);
  assert.deepEqual(steps[0].cues, ["the cache", "the database"]);
  assert.ok(steps[0].slide.startsWith("<div class=") && steps[0].slide.endsWith("</div>"), "the slide is taken as written");

  assert.equal(parseSlideReply(reply().replace("folder\nnone", "folder\nHLD/Caching")).ok && (parseSlideReply(reply().replace("folder\nnone", "folder\nHLD/Caching")) as { folder: string }).folder, "HLD/Caching");
  const odd = parseSlideReply("@@ title\nA\n@@ colour\nred\n@@ step\n@@ say\nHi.\n@@ slide\n<div></div>");
  assert.ok(!odd.ok && /@@ colour. is not a section/.test(odd.errors.join(" ")));
  const none = parseSlideReply("@@ title\nA\n");
  assert.ok(!none.ok && /no `@@ step`/.test(none.errors.join(" ")));
  const early = parseSlideReply("@@ say\nHi.\n@@ step\n@@ say\nHi.\n@@ slide\n<div></div>");
  assert.ok(!early.ok && /before the first/.test(early.errors.join(" ")));
  const twice = parseSlideReply("@@ step\n@@ say\nA.\n@@ say\nB.\n@@ slide\n<div></div>");
  assert.ok(!twice.ok && /twice/.test(twice.errors.join(" ")));
});

test("a slide lesson is stored as JSON that reads back to the same lesson, and its card shows its fullest slide", () => {
  const parsed = parseSlideReply(reply(4, "@@ style\n.node{color:red}\n@@ defs\n<symbol id=\"a\" viewBox=\"0 0 8 8\"><circle cx=\"4\" cy=\"4\" r=\"3\"/></symbol>\n"));
  assert.ok(parsed.ok);
  if (!parsed.ok) return;
  const first = validateLesson(parsed.lesson);
  assert.ok(first.ok, first.ok ? "" : first.errors.join(" | "));
  if (!first.ok) return;
  const again = validateLesson(JSON.parse(serializeLesson(first.lesson)));
  assert.ok(again.ok);
  assert.deepEqual(again.ok && again.lesson, first.lesson);

  const lesson = { ...(first.lesson as { steps: { say: string; slide: string }[] }) };
  const fat = { ...lesson, steps: lesson.steps.map((s, i) => (i === 2 ? { ...s, slide: s.slide + `<div class="in">${"more ".repeat(30)}</div>` } : s)) };
  const p = previewOf(fat as never);
  assert.deepEqual(p, { kind: "slide", index: 2 });
});

test("what the app hears back from Claude: sections become a lesson, JSON still works, and anything else is sent back with the format to use", () => {
  const a = readAnswer(reply(3));
  assert.equal(a.kind, "lesson");
  const bad = readAnswer("I could not do that, sorry.");
  assert.equal(bad.kind, "bad");
  assert.match(bad.kind === "bad" ? bad.errors[0] : "", /sections format/);
  const broken = readAnswer("@@ title\nA\n");
  assert.equal(broken.kind, "bad");
});

test("the page a slide is shown in: no outside access, the kit, the lesson's own CSS and shared symbols, and the stage", () => {
  const doc = slideDocument({ slide: `<div class="in">x</div>`, style: ".a{color:red}", defs: `<symbol id="s"></symbol>`, fontCss: "@font-face{font-family:T}" });
  assert.match(doc, /Content-Security-Policy[^>]*default-src 'none'/);
  assert.ok(!/<script/i.test(doc));
  assert.ok(doc.includes(KIT_CSS) && doc.includes(".a{color:red}") && doc.includes("@font-face{font-family:T}"));
  assert.match(doc, /<defs><symbol id="s"><\/symbol><\/defs>/);
  assert.match(doc, /<div id="stage"><div class="in">x<\/div><\/div>/);
  assert.match(KIT_CSS, /#stage\{[^}]*width:1280px;height:540px/);
  for (const c of ["in", "in-pop", "draw", "flow", "travel", "count", "stagger", "grow-y", "wipe"]) assert.ok(KIT_CSS.includes(`.${c}`), `the kit has .${c}`);
});

test("the design guide's own example is a lesson the checker accepts, so the guide and the checker cannot drift apart", () => {
  const guide = fs.readFileSync(path.join(process.cwd(), "content", "lessons", "AUTHORING-SLIDES.md"), "utf8").replace(/\r\n/g, "\n");
  const example = guide.slice(guide.indexOf("## A complete small example"));
  const text = example.slice(example.indexOf("```\n") + 4, example.indexOf("\n```", example.indexOf("```\n") + 4));
  const r = parseSlideReply(text);
  assert.ok(r.ok, r.ok ? "" : r.errors.join(" | "));
  if (!r.ok) return;
  const check = validateLesson(r.lesson);
  assert.ok(check.ok, check.ok ? "" : check.errors.join(" | "));
});

test("connectors: the line leaves each box where the line between the middles crosses its edge, so it always touches both", () => {
  const a = { x: 100, y: 200, w: 200, h: 100 };
  const b = { x: 600, y: 200, w: 200, h: 100 };
  const c = connect(a, b, "straight", 0)!;
  assert.deepEqual(c.pts, [{ x: 300, y: 250 }, { x: 600, y: 250 }]);
  assert.deepEqual(c.mid, { x: 450, y: 250 });
  // a gap keeps the arrow tip off the box
  assert.deepEqual(connect(a, b, "straight", 6)!.pts, [{ x: 306, y: 250 }, { x: 594, y: 250 }]);
  // a box below and to the right: the line leaves through the side or the bottom, never through the middle of the box
  const diag = connect(a, { x: 500, y: 500, w: 200, h: 100 }, "straight", 0)!;
  const [p, q] = diag.pts;
  assert.ok(p.x >= 100 && p.x <= 300 && p.y >= 200 && p.y <= 300 && (p.x === 300 || p.y === 300), "starts on the edge of the first box");
  assert.ok(q.x >= 500 && q.x <= 700 && q.y >= 500 && q.y <= 600 && (q.x === 500 || q.y === 500), "ends on the edge of the second");
  // two boxes on top of each other have no line between them
  assert.equal(connect(a, a), null);
  // curve and elbow leave the facing sides
  const elbow = connect(a, { x: 600, y: 400, w: 200, h: 100 }, "elbow", 0)!;
  assert.equal(elbow.pts.length, 4);
  assert.deepEqual([elbow.pts[0], elbow.pts[3]], [{ x: 300, y: 250 }, { x: 600, y: 450 }]);
  assert.equal(elbow.pts[1].y, 250);
  assert.equal(elbow.pts[2].x, elbow.pts[1].x);
  const up = connect({ x: 100, y: 400, w: 200, h: 100 }, { x: 100, y: 100, w: 200, h: 100 }, "curve", 0)!;
  assert.deepEqual([up.pts[0], up.pts[3]], [{ x: 200, y: 400 }, { x: 200, y: 200 }]);
  assert.match(pathOf("curve", up.pts), /^M 200 400 C 200 300, 200 300, 200 200$/);
  assert.equal(pathOf("straight", c.pts), "M 300 250 L 600 250");
});

test("the guide names every asset and animation the library has", () => {
  const guide = fs.readFileSync(path.join(process.cwd(), "content", "lessons", "AUTHORING-SLIDES.md"), "utf8");
  for (const n of ASSET_NAMES) assert.ok(new RegExp(`(?:^|[\\s\`:])${n.replace("-", "\\-")}(?:[\\s\`,.)]|$)`, "m").test(guide), `the guide does not mention the asset ${n}`);
  for (const c of ["enter-left", "enter-right", "slide-x", "shake"]) assert.ok(guide.includes(c), `class ${c}`);
});

test("the reply format carries the lesson's own assets", () => {
  const r = parseSlideReply(reply(3).replace("@@ step", `@@ asset ring-buffer\n<svg viewBox="0 0 10 10"><circle cx="5" cy="5" r="4"/></svg>\n@@ step`));
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.deepEqual(Object.keys(r.lesson.assets as object), ["ring-buffer"]);
  const check = validateLesson(r.lesson);
  assert.ok(check.ok, check.ok ? "" : check.errors.join(" | "));
  const noName = parseSlideReply("@@ asset\n<svg viewBox='0 0 1 1'></svg>\n@@ step\n@@ say\nHi.\n@@ slide\n<div></div>");
  assert.ok(!noName.ok && /needs a name/.test(noName.errors.join(" ")));
  // an asset named like one of the library is left out, not refused
  const wrong = validateLesson({ ...r.lesson, assets: { server: `<svg viewBox="0 0 1 1"></svg>` } });
  assert.ok(wrong.ok && !(wrong.lesson as { assets?: object }).assets);
});

test("the guide names every shape", () => {
  const guide = fs.readFileSync(path.join(process.cwd(), "content", "lessons", "AUTHORING-SLIDES.md"), "utf8");
  for (const t of SHAPE_TYPES) assert.ok(new RegExp(`(?:^|[\\s\`])${t.replace("-", "\\-")}(?:[\\s\`,.)]|$)`, "m").test(guide), `the guide does not mention the shape ${t}`);
});

test("a fix is only the slides that were wrong: parsed, merged into the lesson, and asked for in a short retry", async () => {
  const { applyPatch, isSlidePatch, parseSlidePatch } = await import("../../lib/lesson/slideReply");
  const { buildPrompt, planPatch, writeLesson } = await import("../../lib/lesson/lessonGen");
  const patch = parseSlidePatch("Fixed.\n@@ step 2\n@@ slide\n<div class='in'>two, fixed</div>\n@@ step 3\n@@ say\nNew words for the third slide here.\n@@ slide\n<div class='in'>three</div>\n@@ recap\nOne.\nTwo.\nThree.");
  assert.ok(patch.ok);
  if (!patch.ok) return;
  assert.ok(isSlidePatch("@@ step 2\n@@ slide\nx") && !isSlidePatch("@@ step\n@@ slide\nx"));
  assert.deepEqual(patch.patch.steps.map((s) => s.n), [2, 3]);
  assert.deepEqual(patch.patch.head.recap, ["One.", "Two.", "Three."]);
  const lesson = { version: 2, id: "x", title: "T", summary: "S", recap: ["a"], steps: [{ say: "One one one one.", slide: "<div class='in'>1</div>", cues: ["one"] }, { say: "Two two two two.", slide: "<div class='bad'>two</div>" }, { say: "Three three three.", slide: "<div>3</div>", cues: ["three"] }] };
  const merged = applyPatch(lesson, patch.patch);
  assert.ok(merged.ok);
  if (!merged.ok) return;
  const steps = merged.lesson.steps as { say: string; slide: string; cues?: string[] }[];
  assert.equal(steps[0].slide, "<div class='in'>1</div>", "a slide that was not named stays as it was");
  assert.deepEqual(steps[0].cues, ["one"]);
  assert.equal(steps[1].slide, "<div class='in'>two, fixed</div>");
  assert.equal(steps[1].say, "Two two two two.", "the words stay when only the slide is fixed");
  assert.equal(steps[2].say, "New words for the third slide here.");
  assert.equal(steps[2].cues, undefined, "new words with no new cues have none");
  assert.deepEqual(merged.lesson.recap, ["One.", "Two.", "Three."]);
  const out = applyPatch(lesson, { steps: [{ n: 9, slide: "x" }], head: {}, assets: {} });
  assert.ok(!out.ok && /no step 9/.test(out.errors.join(" ")));
  assert.ok(!parseSlidePatch("@@ step\n@@ slide\nx").ok);
  assert.ok(!parseSlidePatch("Sorry.").ok);

  // which pieces the problems are about
  assert.deepEqual(planPatch(["Step 2: `slide` is required.", "Step 5: `say` is required", "`recap` is required for a generated lesson"]), { steps: [2, 5], head: ["recap"] });
  assert.equal(planPatch(["`steps`: a lesson needs at least 3 slides, and this one has 2."]), null, "something about the whole lesson that no slide holds: ask again whole");
  assert.equal(planPatch(Array.from({ length: 9 }, (_, i) => `Step ${i + 1}: x`)), null, "too many slides to fix one by one");

  // the retry prompt carries the slide to fix, the words of the rest, and none of the other slides
  const input = { request: "Caching", folders: [], current: "", authoring: "GUIDE TEXT" };
  const prompt = buildPrompt(input, { errors: ["Step 2: `slide` is required."], previous: "unused", plan: { steps: [2], head: [] }, lesson });
  assert.match(prompt, /## The pieces to fix, as you wrote them\n@@ step 2\n@@ say\nTwo two two two\.\n@@ slide\n<div class='bad'>two<\/div>/);
  assert.match(prompt, /1\. One one one one\.\n2\. \(to fix\) Two two two two\.\n3\. Three three three\./);
  assert.ok(!prompt.includes("<div class='in'>1</div>") && !prompt.includes("<div>3</div>") && !prompt.includes("unused"));
  assert.match(prompt, /Reply with only the corrected pieces/);
  assert.ok(!prompt.includes("Fix every problem and reply again with the complete lesson"));
  const full = buildPrompt(input, { errors: ["`steps` must be a list of 3 to 40 steps."], previous: "THE WHOLE PREVIOUS ANSWER", plan: null, lesson });
  assert.match(full, /THE WHOLE PREVIOUS ANSWER/);
  assert.match(full, /reply again with the complete lesson/);

  // end to end: the first answer has one bad slide, the second is only its fix
  const slide = (n: number, extra = "") => `@@ step\n@@ say\nSlide number ${n} is spoken here in words.\n@@ slide\n<div class="in t-lg">Slide ${n}${extra}</div>\n`;
  const head = "@@ folder\nnone\n@@ id\npatched\n@@ title\nPatched\n@@ summary\nA lesson that is fixed in place.\n@@ recap\nOne point.\nTwo points.\nThree points.\n";
  const first = head + [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (n === 4 ? "@@ step\n@@ say\nSlide number 4 is spoken here in words.\n@@ slide\n\n" : slide(n))).join("");
  const replies = [first, "@@ step 4\n@@ slide\n<div class=\"in t-lg\">Slide 4, fixed</div>"];
  const prompts: string[] = [];
  const result = await writeLesson({ input, ask: async (p) => (prompts.push(p), replies.shift()!) });
  assert.ok(result.ok, result.ok ? "" : result.error);
  if (!result.ok) return;
  assert.equal(result.tries, 2);
  assert.equal(result.lesson.steps.length, 10, "the other nine slides are still there");
  assert.ok((result.lesson.steps[3] as { slide: string }).slide.includes("Slide 4, fixed"));
  assert.ok((result.lesson.steps[0] as { slide: string }).slide.includes("Slide 1"));
  assert.ok(!prompts[1].includes("Slide 7<"), "the second prompt does not carry the slides that were right");
});

test("a lesson is made usable, not refused: unsafe parts are cut out, symbols become words, a cue that is not spoken is dropped, long texts are shortened", () => {
  // unsafe markup
  const dirty = `<div class="in" onclick="x()">hi <script>alert(1)</script><img src="https://x.test/a.png"><iframe src="#a"></iframe><a href="https://x.test">go</a><svg><use href="#ok"/><use href="https://x.test/a.svg#a"/><animate attributeName="x"/></svg><div style="background:url(https://x.test/a.png);color:red">styled</div></div>`;
  const clean = cleanMarkup(dirty);
  assert.ok(!/script|iframe|<img|onclick|<a |<animate|x\.test/.test(clean), clean);
  assert.ok(clean.includes('<use href="#ok"/>') && clean.includes("styled") && clean.includes("color:red"), "what was fine stays");
  assert.equal(cleanMarkup("@import 'x.css'; .a{color:red}", "style"), " .a{color:red}");
  assert.ok(!cleanMarkup("<b>x</b>.a{b:c}", "style").includes("<"));
  // spoken words
  assert.equal(speakable("Best equals 3 < 4 and a*b = c / d"), "Best equals 3 is less than 4 and a times b equals c d");
  assert.equal(speakable("use user_id and `code` {x}"), "use user id and code x");
  const long = "Short first sentence here. " + "More words follow after it. ".repeat(20);
  assert.ok(speakable(long).length <= 280 && speakable(long).endsWith("."));

  const lesson = {
    version: 2, id: "My Lesson!! ", title: "T".repeat(200), summary: "",
    recap: ["x".repeat(500)], chips: ["a".repeat(60), "b", 5],
    steps: [1, 2, 3].map((n) => ({ say: "Reads a = b, then c < d with the cache" + (n === 1 ? "" : " again."), slide: dirty, cues: n === 1 ? ["the cache", "the moon"] : undefined })),
  };
  const r = validateLesson(lesson);
  assert.ok(r.ok, r.ok ? "" : r.errors.join(" | "));
  if (!r.ok || !isSlides(r.lesson)) return;
  assert.equal(r.lesson.id, "my-lesson");
  assert.equal(r.lesson.title.length <= 80, true);
  assert.ok(r.lesson.summary.length > 0, "a missing summary is taken from the first slide's words");
  assert.deepEqual(r.lesson.chips, ["a".repeat(23) + "…", "b"]);
  assert.equal(r.lesson.recap![0].length <= 220, true);
  assert.equal(r.lesson.steps[0].say, "Reads a equals b, then c is less than d with the cache");
  assert.deepEqual(r.lesson.steps[0].cues, ["the cache"], "the cue that is not in the words is dropped");
  assert.ok(!/script|onclick|<img/.test(r.lesson.steps[0].slide));
  // only what cannot be put right is an error, and it starts with the step
  const few = validateLesson({ version: 2, id: "a", title: "T", summary: "S", steps: [{ say: "Hello there.", slide: "<div class='in'>only one</div>" }] });
  assert.ok(!few.ok && /at least 3 slides/.test(few.errors.join(" ")));
  const hole = validateLesson({ version: 2, id: "a", title: "T", summary: "S", steps: [1, 2, 3].map((n) => ({ say: n === 2 ? "" : "Words here.", slide: n === 3 ? "" : "<div class='in'>fine slide</div>" })) });
  assert.ok(!hole.ok && hole.errors.some((e) => /^Step 2: `say` is required/.test(e)) && hole.errors.some((e) => /^Step 3: `slide` is required/.test(e)));
  // slides that stand still, a missing recap and names that do not exist are all accepted
  const still = validateLesson({ version: 2, id: "a", title: "T", summary: "S", assets: { server: "<svg viewBox='0 0 1 1'></svg>", ok: "<svg viewBox='0 0 1 1'></svg>", bad: "<div></div>" }, steps: [1, 2, 3].map(() => ({ say: "Words here.", slide: "<div class='card'><asset name='nope'></asset><shape type='blob' text='x'></shape></div>" })) });
  assert.ok(still.ok);
  if (still.ok && isSlides(still.lesson)) assert.deepEqual(Object.keys(still.lesson.assets ?? {}), ["ok"], "an asset that is not usable is left out");
});

test("the library: the tags become SVG, a name that does not exist is drawn as something else or left out, and the lesson's own assets work", () => {
  const html = expandArt(`<asset name="server" color="#2563eb" class="in"></asset><icon name="server"></icon><asset name="ring" style="width:80px"></asset>`, { ring: `<svg viewBox="0 0 10 10" class="mine"><circle cx="5" cy="5" r="4" class="k1"/></svg>` });
  assert.match(html, /<svg class="as as-server in" style="--c1:#2563eb/);
  assert.match(html, /<svg class="ic"/);
  assert.match(html, /<svg class="as as-ring mine" style="width:80px" viewBox="0 0 10 10"/);
  assert.ok(!/<asset|<icon/.test(html));
  assert.equal(expandArt(`<icon name="rocketship"></icon><asset name="spaceship"></asset>`), "", "a name that does not exist draws nothing");
  assert.match(expandArt(`<shape type="blob" text="x" tone="pink" style="width:100px;height:60px"></shape>`), /shape-rounded/, "an unknown shape is a rounded box");
  for (const n of ASSET_NAMES) assert.ok(assetSvg({ name: n }).includes("<svg"), n);
});

test("shapes: every type draws at the size asked with its label, and a label that is too long is made smaller to fit", () => {
  for (const type of SHAPE_TYPES) {
    const svg = shapeSvg({ type, text: "Label", style: "width:200px;height:120px" });
    assert.match(svg, /^<svg class="shape shape-/);
    assert.match(svg, /width="200" height="120" viewBox="0 0 200 120"/);
    if (!/brace|bracket/.test(type)) assert.ok(svg.includes(">Label</text>"), `${type} has its label`);
  }
  const html = expandArt(`<shape type="hexagon" text="Auth|service" sub="v2" tone="indigo" id="auth" class="abs in-pop" style="left:10px;width:220px;height:130px"></shape>`);
  assert.match(html, /<svg id="auth" class="shape shape-hexagon abs in-pop" style="--fill:#272d62;--stroke:#818cf8;left:10px;width:220px;height:130px" width="220" height="130"/);
  assert.equal((html.match(/<text/g) ?? []).length, 3, "two lines and a sub line");
  assert.equal(shapeSize("circle", "width:100px").h, 100, "a circle is as tall as wide");
  assert.deepEqual(shapeSize("rect", ""), { w: 180, h: 108 });
  const fontOf = (svg: string) => +svg.match(/font-size="(\d+)" font-weight="700"/)![1];
  assert.equal(fontOf(shapeSvg({ type: "rect", text: "Short", style: "width:200px;height:90px" })), 24, "a label that fits keeps its size");
  const small = fontOf(shapeSvg({ type: "rect", text: "A label that is much too long for this box", style: "width:200px;height:90px" }));
  assert.ok(small < 24 && small >= 16, `the label is made smaller (${small}px) but never unreadable`);
});
