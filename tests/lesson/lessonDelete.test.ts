import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { deleteFolder, deleteLesson, type MediaOps } from "../../lib/lesson/lessonDelete";
import { isBuilding, removeMedia } from "../../lib/lesson/lessonMedia";
import { readTree } from "../../lib/lesson/lessons";
import { serializeLesson } from "../../lib/lesson/serialize";
import { goodLesson } from "./lessonFixtures";

function setup() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "lesson-del-"));
  for (const d of ["DSA", "DSA/Arrays", "HLD", "LLD"]) fs.mkdirSync(path.join(root, d), { recursive: true });
  const put = (rel: string, id: string) => fs.writeFileSync(path.join(root, rel), serializeLesson(goodLesson(id)), "utf8");
  put("DSA/one.json", "one");
  put("DSA/Arrays/two.json", "two");
  put("HLD/three.json", "three");
  const removed: string[] = [];
  const media: MediaOps = { remove: (s) => (removed.push(s), { ok: true }) };
  return { root, put, removed, media, done: () => fs.rmSync(root, { recursive: true, force: true }) };
}

test("delete a video: the file and its voice-over go, the rest stays", () => {
  const t = setup();
  try {
    const r = deleteLesson("two", t.root, t.media);
    assert.deepEqual(r, { ok: true, slug: "two", folder: "DSA/Arrays" });
    assert.ok(!fs.existsSync(path.join(t.root, "DSA", "Arrays", "two.json")));
    assert.deepEqual(t.removed, ["two"]);
    assert.deepEqual(readTree(t.root).lessons.map((l) => l.slug).sort(), ["one", "three"]);
    assert.ok(fs.existsSync(path.join(t.root, "DSA", "Arrays")), "the folder it was in is still there");
  } finally {
    t.done();
  }
});

test("delete a video: an unknown or bad id is refused with nothing deleted", () => {
  const t = setup();
  try {
    assert.deepEqual(deleteLesson("nope", t.root, t.media), { ok: false, error: "There is no such video." });
    assert.deepEqual(deleteLesson("../one", t.root, t.media), { ok: false, error: "There is no such video." });
    assert.ok(fs.existsSync(path.join(t.root, "DSA", "one.json")));
    assert.deepEqual(t.removed, []);
  } finally {
    t.done();
  }
});

test("delete a video: a voice-over that another lesson with the same id still uses is kept", () => {
  const t = setup();
  try {
    t.put("HLD/one.json", "one"); // the same id in another folder
    const r = deleteLesson("one", t.root, t.media);
    assert.ok(r.ok);
    assert.deepEqual(t.removed, [], "the other lesson keeps its saved voice-over");
    assert.ok(readTree(t.root).lessons.some((l) => l.slug === "one" && l.lesson), "and it is now the valid one");
  } finally {
    t.done();
  }
});

test("delete a folder: its videos, the folders inside, and their voice-overs; nothing else", () => {
  const t = setup();
  try {
    const r = deleteFolder("dsa", t.root, t.media); // any case
    assert.deepEqual(r, { ok: true, path: "DSA", lessons: 2 });
    assert.ok(!fs.existsSync(path.join(t.root, "DSA")));
    assert.deepEqual(t.removed.sort(), ["one", "two"]);
    const tree = readTree(t.root);
    assert.deepEqual(tree.folders, ["HLD", "LLD"]);
    assert.deepEqual(tree.lessons.map((l) => l.slug), ["three"]);
  } finally {
    t.done();
  }
});

test("delete a folder: an empty one is removed; a missing one is refused", () => {
  const t = setup();
  try {
    assert.deepEqual(deleteFolder("LLD", t.root, t.media), { ok: true, path: "LLD", lessons: 0 });
    assert.ok(!fs.existsSync(path.join(t.root, "LLD")));
    assert.deepEqual(deleteFolder("Nope", t.root, t.media), { ok: false, error: "That folder does not exist." });
    assert.deepEqual(deleteFolder("../x", t.root, t.media), { ok: false, error: "That folder does not exist." });
    assert.deepEqual(deleteFolder("", t.root, t.media), { ok: false, error: "That folder does not exist." }, "the top level cannot be deleted");
  } finally {
    t.done();
  }
});

test("delete a folder: anything that is not a lesson stops it, and nothing is deleted", () => {
  const t = setup();
  try {
    fs.writeFileSync(path.join(t.root, "DSA", "Arrays", "my-notes.md"), "mine");
    const r = deleteFolder("DSA", t.root, t.media);
    assert.ok(!r.ok && /my-notes\.md/.test(r.error) && /not a lesson/.test(r.error));
    assert.ok(fs.existsSync(path.join(t.root, "DSA", "one.json")));
    assert.ok(fs.existsSync(path.join(t.root, "DSA", "Arrays", "two.json")));
    assert.deepEqual(t.removed, []);
  } finally {
    t.done();
  }
});

test("delete a folder: an id that is also used in another folder keeps its voice-over", () => {
  const t = setup();
  try {
    t.put("HLD/one.json", "one");
    assert.ok(deleteFolder("DSA", t.root, t.media).ok);
    assert.deepEqual(t.removed, ["two"], "the id that HLD also uses keeps its saved voice-over");
  } finally {
    t.done();
  }
});

test("removing a voice-over only ever touches data/lessons/<id>", () => {
  for (const bad of ["", "..", "../x", "a/b", "A", "a_b", "-a", "a--b"]) assert.equal(removeMedia(bad).ok, false, bad);
  assert.deepEqual(removeMedia("zz-no-such-lesson-here"), { ok: true }, "nothing there to remove is fine");
});

test("removing a voice-over that is still being made stops the builder instead of refusing", () => {
  const jobs = (globalThis as unknown as { __lessonJobs?: Map<string, { running: boolean; cancelled?: boolean }> }).__lessonJobs;
  assert.ok(jobs, "the media module keeps its jobs on globalThis");
  const slug = "zz-cancel-test";
  const job = { done: 1, total: 5, running: true } as { done: number; total: number; running: boolean; cancelled?: boolean };
  jobs.set(slug, job);
  assert.equal(isBuilding(slug), true);
  assert.deepEqual(removeMedia(slug), { ok: true });
  assert.equal(job.cancelled, true, "the builder is told to write nothing more");
  assert.equal(isBuilding(slug), false);
  assert.equal(jobs.has(slug), false);
});
