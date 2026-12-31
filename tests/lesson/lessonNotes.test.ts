import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { deleteFolder, deleteLesson, type MediaOps } from "../../lib/lesson/lessonDelete";
import { clearLessonJob, startLessonJob, type JobDeps } from "../../lib/lesson/lessonJob";
import { NOTES_MIN_CHARS, notesFileOf, readNotes, saveNotes } from "../../lib/lesson/lessonNotes";
import { checkWithMermaid, cleanNotes, diagramsOf, fixPrompt, makeNotes, notesPrompt, parseFixes, withDiagram } from "../../lib/lesson/lessonNotesGen";
import { clearNotesJobs, notesJobView, startNotesJob, stopNotesJob, type NotesJobDeps } from "../../lib/lesson/lessonNotesJob";
import { getLesson, randomLessons } from "../../lib/lesson/lessons";
import { serializeLesson } from "../../lib/lesson/serialize";
import { goodLesson } from "./lessonFixtures";

const GUIDE_FILE = path.join(process.cwd(), "content", "lessons", "AUTHORING-NOTES.md");
const guide = fs.readFileSync(GUIDE_FILE, "utf8");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The complete small example in the guide: notes the guide itself calls right. */
const EXAMPLE = (() => {
  const m = guide.match(/````markdown\n([\s\S]*?)\n````/);
  assert.ok(m, "the guide has its complete example");
  return m![1];
})();
const lesson = goodLesson("tallest-wall");

/* ------------------------------------------- reading the answer ------------------------------------------- */

test("cleanNotes drops a wrapper fence and a title line, and anything that could run", () => {
  assert.equal(cleanNotes("```markdown\n# Caching\n\nA cache is a bet.\n```"), "A cache is a bet.");
  assert.equal(cleanNotes("# Title\n\nHook."), "Hook.");
  assert.equal(cleanNotes("Hook.\n\n## Part\n\nText."), "Hook.\n\n## Part\n\nText.", "a heading below the hook stays");
  const dirty = cleanNotes('Hi <script>alert(1)</script> there <img src=x onerror="steal()"> <a href="javascript:run()">x</a> <iframe src="//evil"></iframe>end');
  assert.doesNotMatch(dirty, /script|onerror|javascript:|iframe/i);
  assert.match(dirty, /there/);
  assert.match(cleanNotes("<details>\n<summary>Q?</summary>\n\nAnswer.\n</details>"), /<details>[\s\S]*<summary>Q\?<\/summary>[\s\S]*<\/details>/, "details cards stay");
});

test("diagramsOf finds the mermaid fences in order, with the heading above each, and skips a fence inside another", () => {
  const md = ["Hook.", "", "## One", "", "```mermaid", "flowchart TD", "  A --> B", "```", "", "## Two", "", "```java", "// not a diagram", "```", "", "````markdown", "```mermaid", "mindmap", "```", "````", "", "```mermaid", "mindmap", "  root((x))", "```"].join("\n");
  const d = diagramsOf(md);
  assert.deepEqual(d.map((x) => [x.index, x.heading, x.source.split("\n")[0]]), [[1, "One", "flowchart TD"], [2, "Two", "mindmap"]]);
});

test("withDiagram writes one diagram again or takes it out, and the others keep their numbers' meaning", () => {
  const md = "A\n\n```mermaid\nflowchart TD\n  A --> B\n```\n\nB\n\n```mermaid\nmindmap\n  root((x))\n```\n\nC";
  const fixed = withDiagram(md, 1, "flowchart TD\n  X --> Y");
  assert.match(fixed, /X --> Y/);
  assert.equal(diagramsOf(fixed).length, 2);
  const gone = withDiagram(md, 1, null);
  assert.equal(diagramsOf(gone).length, 1);
  assert.match(gone, /^A\n\nB\n\n```mermaid\nmindmap/);
  assert.equal(withDiagram(md, 9, null), md, "a number that is not there changes nothing");
});

test("parseFixes reads the @@ diagram sections, with or without a fence or the parser line", () => {
  const f = parseFixes("@@ diagram 2\nflowchart TD\n  A[\"x (y)\"] --> B\n\n@@ diagram 5 (under \"How it works\")\n```mermaid\nsequenceDiagram\n  A->>B: hi\n```\nParser: Parse error on line 2\n");
  assert.deepEqual([...f.keys()], [2, 5]);
  assert.equal(f.get(2), 'flowchart TD\n  A["x (y)"] --> B');
  assert.equal(f.get(5), "sequenceDiagram\n  A->>B: hi");
  assert.equal(parseFixes("I could not fix them.").size, 0);
});

test("the prompts: the lesson's own words, the guide without its human part, and the fix prompt with the parser's message", () => {
  const p = notesPrompt(lesson, guide);
  assert.ok(p.includes(lesson.title) && p.includes(lesson.steps[0].say));
  assert.ok(p.includes("Picture first, then words") && !p.includes("For people"), "the guide is sent up to its humans part only");
  assert.doesNotMatch(p, /^\?/m, "no condition is left in the text");
  assert.doesNotMatch(p, /Your previous notes were not accepted/);
  assert.match(notesPrompt(lesson, guide, "they have no diagram"), /Your previous notes were not accepted: they have no diagram/);
  const fix = fixPrompt(lesson, [{ n: 3, heading: "How it works", source: "flowchart TD\nA[x (y)]", error: "Parse error on line 2" }]);
  assert.match(fix, /@@ diagram 3 \(under "How it works"\)\nflowchart TD\nA\[x \(y\)\]\nParser: Parse error on line 2/);
  assert.ok(!fix.includes("Picture first"), "a fix does not carry the whole guide");
});

/* ------------------------------------------- the real diagram check ------------------------------------------- */

test("the guide's own example parses, diagram by diagram, with the real Mermaid parser", async () => {
  const diagrams = diagramsOf(EXAMPLE);
  assert.equal(diagrams.length, 3);
  const errors = await checkWithMermaid(diagrams.map((d) => d.source));
  assert.deepEqual(errors, [null, null, null]);
  assert.ok(EXAMPLE.length >= NOTES_MIN_CHARS, "and it is long enough to count as notes");
});

test("the checker reports a diagram that does not parse and one of a type the notes may not use", async () => {
  const errors = await checkWithMermaid([
    'flowchart TD\n  A["Cache (Redis)"] --> B',
    "flowchart TD\n  A[Cache (Redis)] --> B",
    "sequenceDiagram\n  A->>: hi",
    "mindmap\nroot((Topic\n  One",
    "pie title Pets\n  \"Dogs\" : 5",
    "stateDiagram-v2\n  [*] --> A",
  ]);
  assert.equal(errors[0], null, "a quoted label is fine");
  assert.match(errors[1] ?? "", /Parse error/);
  assert.match(errors[2] ?? "", /Parse error/);
  assert.match(errors[3] ?? "", /Parse error/);
  assert.match(errors[4] ?? "", /not one of the allowed types/);
  assert.equal(errors[5], null);
  assert.deepEqual(await checkWithMermaid([]), []);
});

/* ------------------------------------------- the loop ------------------------------------------- */

const BAD = 'flowchart TD\n  A["x"] --> BAD';
const withBad = (md: string) => md.replace("flowchart TD\n    A([App]):::app", BAD + "\n    A([App]):::app").replace(/classDef app[^\n]*\n/, "classDef app fill:#e0e7ff\n");
/** A check that fails any diagram that holds the word BAD, the way the parser would fail a real mistake. */
const stubCheck = async (sources: string[]) => sources.map((s) => (s.includes("BAD") ? "Parse error on line 2: unexpected BAD" : null));
const asks = () => {
  const prompts: string[] = [];
  return { prompts, ask: (replies: string[]) => async (p: string) => (prompts.push(p), replies[Math.min(prompts.length - 1, replies.length - 1)]) };
};

test("makeNotes: a good answer is kept as it is, with its diagrams counted, after one call", async () => {
  const a = asks();
  const steps: string[] = [];
  const r = await makeNotes({ lesson, guide, ask: a.ask([EXAMPLE]), check: checkWithMermaid, onStep: (s) => steps.push(s) });
  assert.ok(r.ok);
  assert.equal(r.diagrams, 3);
  assert.equal(r.dropped, 0);
  assert.equal(r.unchecked, false);
  assert.equal(a.prompts.length, 1);
  assert.equal(r.markdown, EXAMPLE.trim() + "\n");
  assert.deepEqual(steps, ["Claude is writing the notes", "Checking the diagrams"]);
});

test("makeNotes: notes that are too short, or have no diagram, are asked for once more, saying why", async () => {
  const a = asks();
  const r = await makeNotes({ lesson, guide, ask: a.ask(["Too short.", EXAMPLE]), check: stubCheck });
  assert.ok(r.ok);
  assert.equal(a.prompts.length, 2);
  assert.match(a.prompts[1], /Your previous notes were not accepted: they are only 10 characters long/);

  const b = asks();
  const noDiagram = "Text only. ".repeat(200);
  const r2 = await makeNotes({ lesson, guide, ask: b.ask([noDiagram, EXAMPLE]), check: stubCheck });
  assert.ok(r2.ok);
  assert.match(b.prompts[1], /they have no diagram/);
  assert.equal(r2.diagrams, 3);

  const c = asks();
  const still = await makeNotes({ lesson, guide, ask: c.ask(["short", "short again"]), check: stubCheck });
  assert.ok(!still.ok);
  assert.match(still.error, /too short/);
  assert.equal(c.prompts.length, 2, "asked once more, not in a loop");
});

test("makeNotes: only the diagram that failed is sent back, with the parser's message, and the fixed one replaces it", async () => {
  const a = asks();
  const broken = withBad(EXAMPLE);
  assert.equal((await stubCheck(diagramsOf(broken).map((d) => d.source))).filter(Boolean).length, 1, "the fixture has one bad diagram");
  const bad = diagramsOf(broken).find((d) => d.source.includes("BAD"))!;
  const r = await makeNotes({ lesson, guide, ask: a.ask([broken, `@@ diagram ${bad.index}\nflowchart TD\n  A["x"] --> B`]), check: stubCheck });
  assert.ok(r.ok);
  assert.equal(a.prompts.length, 2, "the notes once, the fix once");
  assert.match(a.prompts[1], new RegExp(`@@ diagram ${bad.index} \\(under "[^"]+"\\)`));
  assert.match(a.prompts[1], /Parser: Parse error on line 2: unexpected BAD/);
  assert.ok(a.prompts[1].length < 2500, "the fix prompt is small: it does not carry the notes or the guide");
  assert.ok(!r.markdown.includes("BAD"));
  assert.equal(r.diagrams, 3);
  assert.equal(r.dropped, 0);
});

test("makeNotes: a diagram that cannot be fixed in two rounds is left out, the notes are kept, and the other diagrams stay", async () => {
  const a = asks();
  const broken = withBad(EXAMPLE);
  const bad = diagramsOf(broken).find((d) => d.source.includes("BAD"))!;
  const stillBad = `@@ diagram ${bad.index}\nflowchart TD\n  A --> BAD`;
  const steps: string[] = [];
  const r = await makeNotes({ lesson, guide, ask: a.ask([broken, stillBad, stillBad]), check: stubCheck, onStep: (s) => steps.push(s) });
  assert.ok(r.ok);
  assert.equal(a.prompts.length, 3, "the notes and two fixes, then it stops");
  assert.equal(r.diagrams, 2);
  assert.equal(r.dropped, 1);
  assert.ok(!r.markdown.includes("BAD"));
  assert.ok(steps.includes("Left out 1 diagram that could not be fixed"));
  assert.match(r.markdown, /## How it works/, "the rest of the notes is there");
});

test("makeNotes: when the check cannot run the notes are still kept, and say so", async () => {
  const r = await makeNotes({ lesson, guide, ask: asks().ask([EXAMPLE]), check: async () => { throw new Error("no node"); } });
  assert.ok(r.ok);
  assert.equal(r.unchecked, true);
  assert.equal(r.dropped, 0);
  assert.equal(r.diagrams, 3);
});

/* ------------------------------------------- the files ------------------------------------------- */

function setup() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "lesson-notes-"));
  for (const d of ["DSA", "HLD", "HLD/Databases"]) fs.mkdirSync(path.join(root, d), { recursive: true });
  const put = (rel: string, id: string) => fs.writeFileSync(path.join(root, rel), serializeLesson(goodLesson(id)), "utf8");
  put("DSA/one.json", "one");
  put("HLD/Databases/two.json", "two");
  const removed: string[] = [];
  const media: MediaOps = { remove: (s) => (removed.push(s), { ok: true }) };
  fs.writeFileSync(path.join(root, "AUTHORING-NOTES.md"), guide);
  return { root, put, media, removed, done: () => fs.rmSync(root, { recursive: true, force: true }) };
}

test("notes live next to the lesson: saved, read back, and none for a lesson without them", () => {
  const t = setup();
  try {
    assert.equal(readNotes("one", t.root), null);
    assert.deepEqual(saveNotes("one", EXAMPLE, t.root), { ok: true });
    assert.equal(readNotes("one", t.root), EXAMPLE + "\n");
    assert.ok(fs.existsSync(path.join(t.root, "DSA", "one.md")));
    assert.equal(fs.existsSync(path.join(t.root, "DSA", "one.md.tmp")), false, "no temporary file is left");
    assert.equal(notesFileOf(t.root, { slug: "two", folder: "HLD/Databases" }), path.join(t.root, "HLD", "Databases", "two.md"));
    assert.deepEqual(saveNotes("nope", EXAMPLE, t.root), { ok: false, error: "There is no such video." });
    assert.equal(readNotes("nope", t.root), null);
    assert.equal(getLesson("one", t.root)?.lesson?.id, "one", "the lesson itself is untouched by its notes file");
    fs.writeFileSync(path.join(t.root, "DSA", "one.md"), "  \n");
    assert.equal(readNotes("one", t.root), null, "an empty file is no notes");
  } finally {
    t.done();
  }
});

test("deleting a video deletes its notes, and a folder with notes in it can be deleted, but a stray .md still stops it", () => {
  const t = setup();
  try {
    saveNotes("one", EXAMPLE, t.root);
    saveNotes("two", EXAMPLE, t.root);
    assert.ok(deleteLesson("one", t.root, t.media).ok);
    assert.equal(fs.existsSync(path.join(t.root, "DSA", "one.md")), false);
    assert.ok(fs.existsSync(path.join(t.root, "HLD", "Databases", "two.md")), "another video's notes stay");

    fs.writeFileSync(path.join(t.root, "HLD", "stray.md"), "my own file");
    const refused = deleteFolder("HLD", t.root, t.media);
    assert.ok(!refused.ok);
    assert.match(refused.error, /"stray\.md"/);
    assert.ok(fs.existsSync(path.join(t.root, "HLD", "Databases", "two.json")), "nothing was deleted");

    fs.rmSync(path.join(t.root, "HLD", "stray.md"));
    const done = deleteFolder("HLD", t.root, t.media);
    assert.ok(done.ok, done.ok ? "" : done.error);
    assert.ok(!fs.existsSync(path.join(t.root, "HLD")));
  } finally {
    t.done();
  }
});

/* ------------------------------------------- the jobs ------------------------------------------- */

const jobDeps = (root: string, reply: () => Promise<string>, over: Partial<NotesJobDeps> = {}): NotesJobDeps => ({
  ask: () => reply(),
  check: stubCheck,
  claudeFound: () => true,
  guide: () => guide,
  root,
  ...over,
});
const settle = async (slug: string) => {
  for (let i = 0; i < 300; i++) {
    const v = notesJobView(slug);
    if (v && v.state !== "running") return v;
    await sleep(10);
  }
  throw new Error("the job never finished");
};

test("the notes job writes the notes next to the lesson and reports how many diagrams", async () => {
  clearNotesJobs();
  const t = setup();
  try {
    const r = startNotesJob("one", jobDeps(t.root, async () => EXAMPLE));
    assert.ok(r.ok);
    const v = await settle("one");
    assert.equal(v.state, "done", v.error ?? "");
    assert.deepEqual([v.diagrams, v.dropped], [3, 0]);
    assert.equal(readNotes("one", t.root), EXAMPLE + "\n");
    assert.ok(v.steps.includes("Notes saved"));
  } finally {
    clearNotesJobs();
    t.done();
  }
});

test("the notes job refuses a second one while one runs, an unknown video, and a PC without claude; a failure keeps the old notes", async () => {
  clearNotesJobs();
  const t = setup();
  try {
    saveNotes("one", EXAMPLE, t.root);
    let open: () => void = () => undefined;
    const gate = new Promise<void>((res) => (open = res));
    const slow = jobDeps(t.root, async () => (await gate, "short")); // the first answer waits; every answer is too short
    assert.ok(startNotesJob("one", slow).ok);
    const second = startNotesJob("two", slow);
    assert.ok(!second.ok);
    assert.match(second.error, /already being written/);
    open();
    const v = await settle("one");
    assert.equal(v.state, "failed");
    assert.match(v.error ?? "", /too short/);
    assert.equal(readNotes("one", t.root), EXAMPLE + "\n", "the notes that were there are still there");

    assert.deepEqual(startNotesJob("nope", slow), { ok: false, error: "There is no such video." });
    assert.deepEqual(startNotesJob("one", { ...slow, claudeFound: () => false }), { ok: false, error: "The claude command was not found on this PC." });
    assert.deepEqual(startNotesJob("one", { ...slow, guide: () => null }).ok, true);
    assert.match((await settle("one")).error ?? "", /AUTHORING-NOTES\.md is missing/);
  } finally {
    clearNotesJobs();
    t.done();
  }
});

test("stopping the notes job stops it and saves nothing", async () => {
  clearNotesJobs();
  const t = setup();
  try {
    startNotesJob("one", jobDeps(t.root, () => new Promise<string>(() => undefined)));
    assert.equal(stopNotesJob("one"), true);
    assert.equal(notesJobView("one")?.state, "stopped");
    assert.equal(stopNotesJob("one"), false);
    assert.equal(readNotes("one", t.root), null);
  } finally {
    clearNotesJobs();
    t.done();
  }
});

test("a saved video starts its notes (and a video job without that hook is unchanged)", async () => {
  clearLessonJob();
  const t = setup();
  try {
    const started: string[] = [];
    const deps: JobDeps = {
      ask: async () => JSON.stringify({ folder: null, lesson: goodLesson("fresh-one") }),
      build: () => ({ state: "ready", done: 1, total: 1, steps: [] }),
      status: () => ({ state: "ready", done: 1, total: 1, steps: [] }),
      claudeFound: () => true,
      authoring: () => fs.readFileSync(path.join(process.cwd(), "content", "lessons", "AUTHORING.md"), "utf8"),
      startNotes: (slug) => void started.push(slug),
      root: t.root,
      pollMs: 5,
    };
    assert.ok(startLessonJob({ request: "Explain fresh ideas", folder: "DSA", appPort: 7373 }, deps).ok);
    for (let i = 0; i < 300 && !started.length; i++) await sleep(10);
    assert.deepEqual(started, ["fresh-one"]);
  } finally {
    clearLessonJob();
    t.done();
  }
});

/* ------------------------------------------- more videos ------------------------------------------- */

test("more videos: other valid videos only, at random, never the one being watched, never more than asked", () => {
  const t = setup();
  try {
    for (const id of ["three", "four", "five"]) t.put(`DSA/${id}.json`, id);
    fs.writeFileSync(path.join(t.root, "DSA", "broken.json"), "{ not json");
    const all = ["one", "two", "three", "four", "five"];
    const ids = (random: () => number, count = 4) => randomLessons("one", count, t.root, random).map((e) => e.slug);
    const a = ids(() => 0);
    const b = ids(() => 0.999);
    assert.equal(a.length, 4);
    assert.ok(![...a, ...b].includes("one") && ![...a, ...b].includes("broken"));
    assert.deepEqual([...a].sort(), [...b].sort().length === 4 && a.every((x) => all.includes(x)) ? [...a].sort() : [], "all of them are real videos");
    assert.notDeepEqual(a, b, "a different draw picks differently");
    assert.equal(randomLessons("one", 2, t.root).length, 2);
    assert.equal(randomLessons("one", 0, t.root).length, 0);
    assert.equal(randomLessons("one", 99, t.root).length, 4, "only as many as there are");
    assert.equal(randomLessons("nobody", 99, t.root).length, 5, "an unknown video leaves every video to pick from");
    assert.equal(new Set(randomLessons("one", 4, t.root).map((e) => e.slug)).size, 4, "no video twice");
  } finally {
    t.done();
  }
});
