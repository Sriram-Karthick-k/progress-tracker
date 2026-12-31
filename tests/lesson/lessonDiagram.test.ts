import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { centreOf, GRID, along, dockOf, leave, lengthOf, linkLength } from "../../lib/lesson/diagram";
import { route } from "../../lib/lesson/graph";
import { allScenes } from "../../lib/lesson/scene";
import { serializeLesson } from "../../lib/lesson/serialize";
import { validateLesson } from "../../lib/lesson/validate";
import type { Lesson, Op } from "../../lib/lesson/types";
import { ASSUME, base62, buildUrlShortener, estimate } from "../../scripts/lessons/url-shortener";

const FILE = path.join(__dirname, "..", "..", "content", "lessons", "HLD", "url-shortener.json");

/** A tiny system diagram lesson to break in different ways. */
function diagram(extra: Op[] = [], steps = 3): unknown {
  const base: Op[] = [
    { id: "a", kind: "component", label: "Client", icon: "client", col: 0, row: 1.5 },
    { id: "b", kind: "component", label: "Server", icon: "server", col: 3, row: 1.5 },
    { id: "ab", kind: "link", from: "a", to: "b" },
    { id: "p", kind: "packet", at: "a", label: "request" },
  ];
  return {
    version: 1,
    id: "probe",
    title: "Probe",
    summary: "A probe.",
    steps: [{ say: "One part.", ops: base }, { say: "Two part.", ops: extra }, ...Array.from({ length: steps - 2 }, () => ({ say: "More.", ops: [] }))],
  };
}
const errorsOf = (input: unknown) => {
  const r = validateLesson(input);
  return r.ok ? [] : r.errors;
};

test("a small diagram with a packet that moves along a link is valid", () => {
  assert.deepEqual(errorsOf(diagram([{ id: "p", at: "b" }])), []);
});

test("components must stay on the grid, use a known icon and not overlap", () => {
  assert.ok(errorsOf(diagram([{ id: "c", kind: "component", label: "X", icon: "client", col: 9, row: 0 }])).some((e) => /col/.test(e)));
  assert.ok(errorsOf(diagram([{ id: "c", kind: "component", label: "X", icon: "client", col: 1, row: 0.3 }])).some((e) => /row/.test(e)));
  assert.ok(errorsOf(diagram([{ id: "c", kind: "component", label: "X", icon: "rocket", col: 5, row: 0 }])).some((e) => /icon/.test(e)));
  assert.ok(errorsOf(diagram([{ id: "c", kind: "component", label: "X", icon: "cache", col: 3, row: 2 }])).some((e) => /overlap/.test(e)));
});

test("a link needs room for its arrow, and cannot repeat a connection", () => {
  const close = errorsOf(diagram([{ id: "c", kind: "component", label: "X", icon: "cache", col: 4, row: 1.5 }, { id: "bc", kind: "link", from: "b", to: "c" }]));
  assert.ok(close.some((e) => /too close/.test(e)), close.join("|"));
  const twice = errorsOf(diagram([{ id: "ba", kind: "link", from: "b", to: "a" }]));
  assert.ok(twice.some((e) => /repeats a connection/.test(e)), twice.join("|"));
});

test("a packet can only travel where a chain of links goes", () => {
  const island = { id: "z", kind: "component", label: "Alone", icon: "queue", col: 6, row: 0 } as Op;
  const e = errorsOf(diagram([island, { id: "p", at: "z" }]));
  assert.ok(e.some((m) => /no chain of links/.test(m)), e.join("|"));
});

test("boxes and components cannot share a scene, and removing a component removes its links and packets", () => {
  const mixed = errorsOf(diagram([{ id: "bx", kind: "box", value: 3 }]));
  assert.ok(mixed.some((m) => /either boxes or components or a canvas drawing/.test(m)), mixed.join("|"));
  const lesson = diagram([{ id: "b", gone: true }]) as Lesson;
  const scenes = allScenes(lesson);
  assert.deepEqual(scenes[1].nodes.map((n) => n.id), ["a", "p"]); // the link "ab" went with "b"
});

test("routes go through the components between two others, the shortest way", () => {
  const links = [{ from: "a", to: "b" }, { from: "b", to: "c" }, { from: "c", to: "d" }, { from: "a", to: "d" }];
  assert.deepEqual(route(links, "a", "c"), ["a", "b", "c"]);
  assert.deepEqual(route(links, "d", "a"), ["d", "a"]);
  assert.equal(route(links, "a", "zz"), null);
});

test("geometry: columns and rows, where a line leaves a card, and how far along a path a point is", () => {
  const a = centreOf(0, 1.5);
  const b = centreOf(3, 1.5);
  assert.equal(b.y, a.y);
  assert.ok(Math.abs(b.x - a.x - (3 * GRID.width) / 7) < 1e-9);
  const out = leave(a, b);
  assert.ok(Math.abs(out.x - (a.x + GRID.cardW / 2)) < 1e-9 && out.y === a.y);
  assert.ok(linkLength(a, b) > GRID.minLink);
  assert.equal(linkLength(centreOf(0, 0), centreOf(1, 0)) < GRID.minLink, true); // neighbouring columns leave no room
  const path2 = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 50 }];
  assert.equal(lengthOf(path2), 150);
  assert.deepEqual(along(path2, 125), { x: 100, y: 25 });
  assert.deepEqual(dockOf({ x: 100, y: 200 }, 0, 1), { x: 100, y: 200 - GRID.cardH / 2 - 14 });
});

// ---- the URL shortener lesson ---------------------------------------------------------------------------------------------

test("the URL shortener lesson is valid and is exactly what its generator writes", () => {
  const lesson = buildUrlShortener();
  assert.equal(validateLesson(lesson).ok, true);
  assert.equal(fs.readFileSync(FILE, "utf8"), serializeLesson(lesson), "run npx tsx scripts/lessons/url-shortener.ts after changing the generator");
});

test("the numbers in the lesson are the arithmetic of its assumptions", () => {
  const e = estimate();
  assert.equal(e.writesPerSec, 40); // 100 million a month over 30 days is 38.6 a second
  assert.equal(e.readsPerSec, 4000);
  assert.equal(e.links, 6e9);
  assert.equal(e.storageTB, 3);
  assert.equal(e.codeLength, 6);
  assert.ok(Math.pow(62, e.codeLength) >= e.links && Math.pow(62, e.codeLength - 1) < e.links, "the shortest code that is long enough");
  assert.equal(e.dbReadsPerSec, 400);
  assert.equal(ASSUME.cacheHit, 0.9);
  const text = JSON.stringify(buildUrlShortener());
  assert.ok(text.includes('"writes","value":"40/s"') || text.includes('"label":"writes","value":"40/s"'));
});

test("base 62 round trips and gives the code shown in the lesson", () => {
  const decode = (s: string) => [...s].reduce((n, ch) => n * 62 + "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz".indexOf(ch), 0);
  for (const n of [0, 1, 61, 62, 3843, 1_000_000_000, 56_800_235_583]) assert.equal(decode(base62(n)), n);
  assert.equal(base62(1_000_000_000).length, 6);
  assert.ok(JSON.stringify(buildUrlShortener()).includes(base62(1_000_000_000)));
});

test("a diagram never has two things on top of each other, at any step of the lesson", () => {
  for (const scene of allScenes(buildUrlShortener())) {
    const parts = scene.nodes.filter((n) => n.kind === "component") as { id: string; col: number; row: number }[];
    for (let i = 0; i < parts.length; i++)
      for (let j = i + 1; j < parts.length; j++) assert.ok(Math.abs(parts[i].col - parts[j].col) >= 1 || Math.abs(parts[i].row - parts[j].row) >= 1, `${parts[i].id} / ${parts[j].id}`);
  }
});

// ---- the voice-over is made once -------------------------------------------------------------------------------------------

test("a saved voice-over is found by the text of each line: nothing is made again after a restart, a reorder or an edit elsewhere", async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "lessons-"));
  const here = process.cwd();
  process.chdir(tmp);
  try {
    const media = await import("../../lib/lesson/lessonMedia");
    const lines = ["First line.", "Second line.", "Third line."];
    const lesson = (say: string[]): Lesson => ({ version: 1, id: "demo", title: "Demo", summary: "Demo.", steps: say.map((s) => ({ say: s, ops: [] })) });
    const dir = path.join(tmp, "data", "lessons", "demo");
    fs.mkdirSync(dir, { recursive: true });
    // what the FIRST version of the cache wrote: clips keyed by step number
    const steps: Record<string, unknown> = {};
    lines.forEach((say, i) => {
      const hash = media.hashOf(say);
      const file = `step-0${i + 1}-${hash}.wav`;
      fs.writeFileSync(path.join(dir, file), Buffer.from("RIFF"));
      steps[String(i)] = { hash, file, durationSec: 1 + i, words: [], aligned: true };
    });
    fs.writeFileSync(path.join(dir, "manifest.json"), JSON.stringify({ version: 1, steps }));

    const ready = media.mediaStatus("demo", lesson(lines));
    assert.equal(ready.state, "ready", "clips made by the first version are used as they are");
    assert.equal(ready.steps[2]?.durationSec, 3);

    const moved = media.mediaStatus("demo", lesson([lines[2], lines[0], lines[1]]));
    assert.equal(moved.state, "ready", "reordering steps needs no new clip");
    const inserted = media.mediaStatus("demo", lesson([lines[0], "A brand new line.", lines[1], lines[2]]));
    assert.equal(inserted.state, "missing");
    assert.equal(inserted.done, 3, "only the new line is missing");
    assert.equal(inserted.steps[1], null);
    const doubled = media.mediaStatus("demo", lesson([lines[0], lines[0], lines[1]]));
    assert.equal(doubled.state, "ready", "a repeated line shares one clip");

    assert.equal(media.clipPath("demo", `step-01-${media.hashOf(lines[0])}.wav`) !== null, true);
    assert.equal(media.clipPath("demo", "../manifest.json"), null);
    assert.equal(media.clipPath("demo", "step-01-zzzzzzzz.wav"), null);
  } finally {
    process.chdir(here);
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
