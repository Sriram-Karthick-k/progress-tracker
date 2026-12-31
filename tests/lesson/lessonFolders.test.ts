import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createFolder, folderView, freeId, getLesson, matchFolder, readTree, saveLesson } from "../../lib/lesson/lessons";
import { crumbs, folderLabel, folderNameProblem, parentOf, parseFolder } from "../../lib/lesson/lessonPath";
import { serializeLesson } from "../../lib/lesson/serialize";
import { validateLesson } from "../../lib/lesson/validate";
import type { Lesson } from "../../lib/lesson/types";
import { authoringExamples } from "./lessonFixtures";

const lessonWith = (id: string): Lesson => ({ ...authoringExamples()[0], id });
const put = (root: string, rel: string, lesson: Lesson) => fs.writeFileSync(path.join(root, rel), serializeLesson(lesson), "utf8");

function tmpRoot(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "lessons-"));
  fs.mkdirSync(path.join(root, "DSA", "Arrays"), { recursive: true });
  fs.mkdirSync(path.join(root, "HLD"));
  fs.mkdirSync(path.join(root, "LLD"));
  return root;
}

test("AUTHORING.md: every complete example is a valid lesson", () => {
  const all = authoringExamples();
  assert.ok(all.length >= 3, "a boxes example, a diagram example and a canvas example");
  for (const l of all) {
    const c = validateLesson(l);
    assert.ok(c.ok, c.ok ? "" : `${l.id}: ${c.errors.join(" | ")}`);
  }
  assert.ok(all.some((l) => l.steps.some((s) => s.ops.some((o) => o.kind === "box"))));
  assert.ok(all.some((l) => l.steps.some((s) => s.ops.some((o) => o.kind === "component"))));
  assert.ok(all.some((l) => l.steps.some((s) => s.ops.some((o) => o.kind === "node"))) && all.some((l) => l.steps.some((s) => s.ops.some((o) => o.kind === "edge"))));
});

test("folder paths: valid names only, so a path can never leave content/lessons", () => {
  assert.deepEqual(parseFolder(""), []);
  assert.deepEqual(parseFolder(null), []);
  assert.deepEqual(parseFolder("DSA"), ["DSA"]);
  assert.deepEqual(parseFolder("DSA/Arrays"), ["DSA", "Arrays"]);
  assert.deepEqual(parseFolder(" DSA / Two pointers "), ["DSA", "Two pointers"]);
  for (const bad of ["..", "a/../b", "a\\b", "/x", "x/", ".hidden", "a//b", "a/b/c/d", "x".repeat(31), "name.with.dots", "C:/x", 5, {}]) {
    assert.equal(parseFolder(bad), null, String(bad));
  }
});

test("folder helpers: crumbs, parent, label, name problems", () => {
  assert.deepEqual(crumbs("DSA/Arrays"), [{ name: "DSA", path: "DSA" }, { name: "Arrays", path: "DSA/Arrays" }]);
  assert.deepEqual(crumbs(""), []);
  assert.equal(parentOf("DSA/Arrays"), "DSA");
  assert.equal(parentOf("DSA"), "");
  assert.equal(folderLabel("DSA/Arrays"), "Arrays");
  assert.equal(folderLabel(""), "Video lessons");
  assert.equal(folderNameProblem("Concurrency"), null);
  assert.match(folderNameProblem("")!, /name/);
  assert.match(folderNameProblem("a/b")!, /letters/);
});

test("tree: folders, nested folders, lessons in the right folder, counts", () => {
  const root = tmpRoot();
  try {
    put(root, "top-one.json", lessonWith("top-one"));
    put(root, "DSA/a-one.json", lessonWith("a-one"));
    put(root, "DSA/Arrays/deep-one.json", lessonWith("deep-one"));
    fs.mkdirSync(path.join(root, ".hidden"));
    fs.mkdirSync(path.join(root, "bad.name"));
    fs.writeFileSync(path.join(root, "DSA", "notes.txt"), "not a lesson");
    const tree = readTree(root);
    assert.deepEqual(tree.folders, ["DSA", "DSA/Arrays", "HLD", "LLD"]);
    assert.deepEqual(tree.lessons.map((l) => `${l.folder}|${l.slug}`).sort(), ["DSA/Arrays|deep-one", "DSA|a-one", "|top-one"]);

    const top = folderView(tree, "")!;
    assert.deepEqual(top.folders.map((f) => [f.name, f.lessons, f.folders]), [["DSA", 2, 1], ["HLD", 0, 0], ["LLD", 0, 0]]);
    assert.deepEqual(top.lessons.map((l) => l.slug), ["top-one"]);
    const dsa = folderView(tree, "DSA")!;
    assert.deepEqual(dsa.folders.map((f) => [f.path, f.lessons]), [["DSA/Arrays", 1]]);
    assert.deepEqual(dsa.lessons.map((l) => l.slug), ["a-one"]);
    assert.equal(folderView(tree, "Nope"), null);
    assert.deepEqual(folderView(tree, "LLD"), { folders: [], lessons: [] });
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("tree: a lesson is found by its id in any folder; broken files are listed with their problems", () => {
  const root = tmpRoot();
  try {
    put(root, "DSA/Arrays/deep-one.json", lessonWith("deep-one"));
    fs.writeFileSync(path.join(root, "HLD", "broken.json"), "{ not json");
    put(root, "HLD/wrong-id.json", lessonWith("other-id"));
    put(root, "LLD/deep-one.json", lessonWith("deep-one")); // the same id again
    const found = getLesson("deep-one", root)!;
    assert.equal(found.folder, "DSA/Arrays");
    assert.ok(found.lesson);
    assert.equal(getLesson("nothing-here", root), null);
    assert.equal(getLesson("../x", root), null);
    const tree = readTree(root);
    assert.match(tree.lessons.find((l) => l.slug === "broken")!.errors[0], /not valid JSON/);
    assert.match(tree.lessons.find((l) => l.slug === "wrong-id")!.errors[0], /must match/);
    const dup = tree.lessons.filter((l) => l.slug === "deep-one");
    assert.equal(dup.length, 2);
    assert.ok(dup.some((l) => l.lesson === null && /also used in/.test(l.errors[0])), "the second file with an id is reported");
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("matchFolder ignores case like the file system does, and never invents a folder", () => {
  const root = tmpRoot();
  try {
    const tree = readTree(root);
    assert.equal(matchFolder(tree, "dsa"), "DSA");
    assert.equal(matchFolder(tree, "dsa/ARRAYS"), "DSA/Arrays");
    assert.equal(matchFolder(tree, "Concurrency"), null);
    assert.equal(matchFolder(tree, ""), null);
    assert.equal(matchFolder(tree, ".."), null);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("createFolder: one level at a time, no duplicates, no escaping", () => {
  const root = tmpRoot();
  try {
    assert.deepEqual(createFolder("", "Concurrency", root), { ok: true, path: "Concurrency" });
    assert.ok(fs.statSync(path.join(root, "Concurrency")).isDirectory());
    assert.deepEqual(createFolder("dsa", "Trees", root), { ok: true, path: "DSA/Trees" });
    const dup = createFolder("", "hld", root);
    assert.ok(!dup.ok && /already a folder/.test(dup.error));
    const missing = createFolder("Nope", "X", root);
    assert.ok(!missing.ok && /does not exist/.test(missing.error));
    assert.deepEqual(createFolder("DSA/Arrays", "Third", root), { ok: true, path: "DSA/Arrays/Third" });
    const deep = createFolder("DSA/Arrays/Third", "Fourth", root);
    assert.ok(!deep.ok && /levels deep/.test(deep.error));
    for (const bad of ["", "../evil", "a/b", ".x", "x".repeat(31)]) assert.equal(createFolder("", bad, root).ok, false, bad);
    assert.ok(!fs.existsSync(path.join(root, "..", "evil")));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("freeId and saveLesson: a taken or reserved id gets a number, and the file loads back", () => {
  const root = tmpRoot();
  try {
    put(root, "DSA/lru-cache.json", lessonWith("lru-cache"));
    const tree = readTree(root);
    assert.equal(freeId(tree, "fresh-id"), "fresh-id");
    assert.equal(freeId(tree, "lru-cache"), "lru-cache-2");
    assert.equal(freeId(tree, "generate"), "generate-2", "an id the API routes use");
    assert.equal(freeId(tree, "folders"), "folders-2");

    const a = saveLesson("dsa", lessonWith("lru-cache"), root);
    assert.equal(a.slug, "lru-cache-2");
    assert.equal(a.folder, "DSA");
    const b = saveLesson("", lessonWith("lru-cache"), root);
    assert.equal(b.slug, "lru-cache-3");
    assert.ok(fs.existsSync(path.join(root, "lru-cache-3.json")));
    const back = getLesson("lru-cache-2", root)!;
    assert.ok(back.lesson, back.errors.join(" "));
    assert.equal(back.lesson!.id, "lru-cache-2");
    assert.equal(back.folder, "DSA");
    assert.throws(() => saveLesson("Nope", lessonWith("x-lesson"), root), /does not exist/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("the lessons that ship live in DSA and HLD, with LLD ready", () => {
  const tree = readTree();
  const where = (slug: string) => tree.lessons.find((l) => l.slug === slug)?.folder;
  assert.equal(where("container-with-most-water"), "DSA");
  assert.equal(where("url-shortener"), "HLD");
  for (const f of ["DSA", "LLD", "HLD"]) assert.ok(tree.folders.includes(f), f);
  assert.ok(tree.lessons.every((l) => l.lesson), "every shipped lesson passes the check");
});
