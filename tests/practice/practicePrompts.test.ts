import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fillPrompt } from "../../lib/claude/promptTemplate";
import { loadPrompt, promptsDir, renderPrompt } from "../../lib/claude/promptFile";
import { promptFor } from "../../lib/claude/claudeJob";
import { promptFor as chatPromptFor } from "../../components/practice/NewSession";

/* ---------------------------------------- the template ---------------------------------------- */

test("a prompt text: // lines are notes, ${name} is filled in, ?name lines are kept only when the value is set", () => {
  const t = ["// a note about ${nothing}", "Hello ${who}.", "?mood You feel ${mood}.", "?kind=a Only for a.", "?kind=b Only for b.", "", "Bye."].join("\n");
  assert.equal(fillPrompt(t, { who: "Sam", mood: "", kind: "a" }), "Hello Sam.\nOnly for a.\n\nBye.");
  assert.equal(fillPrompt(t, { who: "Sam", mood: "calm", kind: "b" }), "Hello Sam.\nYou feel calm.\nOnly for b.\n\nBye.");
  assert.equal(fillPrompt(t, { who: "Sam", mood: "calm", kind: "b" }, { join: true }), "Hello Sam. You feel calm. Only for b. Bye.");
  assert.equal(fillPrompt("n = ${n}", { n: 0 }), "n = 0", "a zero is a value");
  assert.equal(fillPrompt("\uFEFFA\r\nB\r\n", {}), "A\nB", "a Windows editor's BOM and CRLF are harmless");
});

test("conditions: ?!name, name=a|b, name!=a|b, {?name text} inside a line, and a dropped line leaves no double gap", () => {
  const t = [
    "Top",
    "?!who Nobody.",
    "?kind=a|b Is a or b.",
    "?kind!=a|b Is neither.",
    "",
    "?who Hello ${who}.",
    "",
    "End{?who  by ${who}}{?!who  alone}{?kind=c  (c)}.",
  ].join("\n");
  assert.equal(fillPrompt(t, { who: "", kind: "a" }), "Top\nNobody.\nIs a or b.\n\nEnd alone.");
  assert.equal(fillPrompt(t, { who: "Sam", kind: "c" }), "Top\nIs neither.\n\nHello Sam.\n\nEnd by Sam (c).");
  assert.throws(() => fillPrompt("?!zzz x", { a: 1 }), /\?zzz/);
  assert.throws(() => fillPrompt("A {?zzz x}", { a: 1 }), /\?zzz/);
  assert.equal(fillPrompt('{"json": {"a": 1}} ${n}', { n: 2 }), '{"json": {"a": 1}} 2', "braces that are not a condition are left alone");
});

test("a typo in a prompt file is an error that names it, never text that reaches the model", () => {
  assert.throws(() => fillPrompt("Run ${comand} now", { command: "x" }), /\$\{comand\}.*command/);
  assert.throws(() => fillPrompt("?flag A line", { other: "x" }), /\?flag/);
});

test("renderPrompt reads the file again on every call, names the file in an error, and refuses a path", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "prompts-"));
  const before = process.env.PROMPTS_DIR;
  process.env.PROMPTS_DIR = dir;
  try {
    assert.equal(promptsDir(), dir);
    fs.mkdirSync(path.join(dir, "area"));
    fs.writeFileSync(path.join(dir, "area", "demo.md"), "One ${a}.");
    assert.equal(renderPrompt("area/demo", { a: 1 }), "One 1.");
    fs.writeFileSync(path.join(dir, "area", "demo.md"), "Two ${a}.");
    assert.equal(renderPrompt("area/demo", { a: 1 }), "Two 1.", "an edit applies at once");
    fs.writeFileSync(path.join(dir, "area", "demo.md"), "Bad ${zzz}.");
    assert.throws(() => renderPrompt("area/demo", { a: 1 }), /content\/prompts\/area\/demo\.md: .*zzz/);
    assert.throws(() => loadPrompt("../secrets"), /not a prompt name/);
    assert.throws(() => loadPrompt("/etc/passwd"), /not a prompt name/);
    assert.throws(() => loadPrompt("missing"));
  } finally {
    if (before === undefined) delete process.env.PROMPTS_DIR;
    else process.env.PROMPTS_DIR = before;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

/* ------------------------------------- the files that ship ------------------------------------- */

test("the app's Generate prompt is the file's text: the draw command with the seed, and the check that needs the draw", () => {
  const dsa = promptFor("dsa", 16, 5, null, null, 123456);
  assert.match(dsa, /^Create practice 16: DSA, a blind set of 5 problems\. First read content\/notes\/practice\/overview\.md/);
  assert.match(dsa, /node scripts\/practice-tools\.mjs pool --kind dsa --count 5 --seed 123456 once/);
  assert.match(dsa, /node scripts\/practice-tools\.mjs check 16 --require-draw and fix/);
  assert.ok(!/time box|difficulty:/i.test(dsa.replace(/\bpool\b.*$/, "")), "no time box or difficulty line when none was chosen");
  assert.ok(!dsa.includes("\n"), "one paragraph: it travels on a command line");
  assert.ok(!dsa.includes("${") && !dsa.includes("//"), "nothing unfilled and no notes");

  const both = promptFor("mysql", 17, 4, 60, "easy", 9);
  assert.match(both, /^Create practice 17: MySQL, 4 tasks\. The user chose the time box: 1 hour in total\./);
  assert.match(both, /The user chose the difficulty: Easy only\./);
  assert.match(both, /pool --kind mysql --count 4 --difficulty easy --seed 9 once/);
  assert.match(both, /check 17 --time-box 60 --difficulty easy --require-draw/);
  assert.match(promptFor("hld", 3, 2, null, "medium", 1), /^Create practice 3: HLD, 2 design problems\./);
  assert.match(promptFor("lld", 3, 2, null, "medium", 1), /^Create practice 3: LLD, 2 design problems\./);
});

test("the words you paste into Claude Code are the file's text, the same as before", () => {
  const t = loadPrompt("practice/chat");
  assert.equal(chatPromptFor(t, "dsa", 5, 5), "Create practice 5: DSA, a blind set of 5 problems. Use the practice skill.");
  assert.equal(chatPromptFor(t, "mysql", 6, 4, 10080, "easy"), "Create practice 6: MySQL, 4 tasks. With a time box of 1 week. Difficulty: Easy only. Use the practice skill.");
  assert.equal(chatPromptFor(t, "hld", 7, 2, null, "medium"), "Create practice 7: HLD, 2 design problems. Difficulty: up to Medium. Use the practice skill.");
  assert.match(chatPromptFor("Use ${nope}", "dsa", 1, 1), /^content\/prompts\/practice\/chat\.md: .*nope/, "a typo in the file is shown in the box, not a crash");
});

const promptFiles = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? promptFiles(path.join(dir, e.name)).map((f) => path.join(e.name, f)) : [e.name]));

test("every prompt file holds only the prompt: no headings, tables, code fences or explanation, and the prompts render with the values the app gives", () => {
  const root = path.join(process.cwd(), "content", "prompts");
  const files = promptFiles(root).map((f) => f.split(path.sep).join("/")).sort();
  assert.deepEqual(files, [
    "english/lines.md", "english/partner.md", "english/recap-system.md", "english/recap.md", "english/turn.md",
    "interview/affect.md", "interview/analyst.md", "interview/design-question.md", "interview/history.md", "interview/interviewer.md", "interview/job.md",
    "interview/lines.md", "interview/plan-parts.md", "interview/plan.md", "interview/planner.md", "interview/pressure.md", "interview/rubric.md", "interview/summary-round.md", "interview/summary.md", "interview/turn.md", "interview/writer.md",
    "lessons/feedback.md", "lessons/generate-slides.md", "lessons/notes.md",
    "plan/context.md", "plan/week.md",
    "practice/chat.md", "practice/draw.md", "practice/generate.md", "practice/review-parts.md", "practice/review-system.md", "practice/review.md",
    "shared/ask.md",
  ]);
  for (const f of files) {
    const text = fs.readFileSync(path.join(root, f), "utf8");
    // lessons/generate-slides.md is a prompt that itself uses "## ..." section headings (the lesson format it hands Claude is written that way)
    assert.ok(!/^(#|\||```)/m.test(f === "lessons/generate-slides.md" ? text.replace(/^## .*$/gm, "") : text), `${f} has a heading, a table or a code fence: only the prompt belongs in it`);
    assert.ok(!/^\s*\/\//m.test(text), `${f} has a note line: only the prompt belongs in it`);
  }
  for (const track of ["dsa", "mysql", "lld", "hld"] as const) assert.doesNotThrow(() => promptFor(track, 1, 1, 30, "medium", 1));
});

/* ----------------------------------- the draw's own words ----------------------------------- */

test("the words above a draw come from content/prompts/practice/draw.md: pool prints them, and a changed file changes them", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "draw-words-"));
  try {
    fs.mkdirSync(path.join(dir, "notes"));
    const prompts = path.join(dir, "prompts");
    fs.mkdirSync(path.join(prompts, "practice"), { recursive: true });
    fs.writeFileSync(path.join(prompts, "practice", "draw.md"), "// my own words\nMY WORDS for ${kind}, seed ${seed}.\n?kind=lld Setting only.\n");
    const run = () => spawnSync(process.execPath, ["scripts/practice-tools.mjs", "pool", "--kind", "lld", "--count", "2", "--seed", "11"], {
      cwd: process.cwd(),
      env: { ...process.env, PRACTICE_NOTES_DIR: path.join(dir, "notes"), PRACTICE_DRAW_FILE: path.join(dir, "draws.json"), PROMPTS_DIR: prompts },
      encoding: "utf8",
    });
    const r = run();
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /^MY WORDS for lld, seed 11\. Setting only\.$/m);
    fs.writeFileSync(path.join(prompts, "practice", "draw.md"), "CHANGED ${seed}\n");
    assert.match(run().stdout, /^CHANGED 11$/m);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
