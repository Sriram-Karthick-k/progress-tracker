import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { CONSOLE_SNIPPET, COPY_COMMAND, parseSolvedPaste } from "../../lib/problems/leetcodeImport";
import { addSolved, handoverList, ledgerSummary, markTracked, solvedEntry, solvedNumbers } from "../../lib/problems/leetcodeSolved";
import { needsDone } from "../../lib/progress/trackerBackfill";
import { parseSession, type DsaSession } from "../../lib/practice/practiceParse";
import { PROBLEMS } from "../../lib/problems/problems";

// Every file the code reads is pointed at a temporary folder, so these tests never touch your notes, draws, progress or ledger.
const root = fs.mkdtempSync(path.join(os.tmpdir(), "solved-"));
const notes = path.join(root, "notes");
fs.mkdirSync(notes);
const files = {
  draws: path.join(root, "draws.json"),
  catalogue: path.join(root, "catalogue.json"),
  progress: path.join(root, "progress.json"),
  solved: path.join(root, "solved.json"),
};
process.env.PRACTICE_NOTES_DIR = notes;
process.env.PRACTICE_DRAW_FILE = files.draws;
process.env.PRACTICE_CATALOGUE_FILE = files.catalogue;
process.env.PRACTICE_PROGRESS_FILE = files.progress;
process.env.LEETCODE_SOLVED_FILE = files.solved;

const wipe = () => {
  for (const f of [...Object.values(files), ...fs.readdirSync(notes).map((n) => path.join(notes, n))]) fs.rmSync(f, { force: true });
};
const allDone = () => fs.writeFileSync(files.progress, JSON.stringify({ progress: Object.fromEntries(PROBLEMS.map((p) => [p.id, { status: "DONE" }])) }));

test.after(() => fs.rmSync(root, { recursive: true, force: true }));

/* ----------------------------------------- reading the paste ----------------------------------------- */

test("the import reads the snippet's output, keeping only solved problems and counting the rest", () => {
  const r = parseSolvedPaste(JSON.stringify({ leetcodeProgress: [[1, "SOLVED"], [2, "ATTEMPTED"], [3, "SOLVED"], [4, null], [404, "SOLVED"]] }));
  assert.ok(r.ok);
  assert.deepEqual(r.solved, [1, 3, 404]);
  assert.equal(r.seen, 5);
  assert.deepEqual(r.statuses, { SOLVED: 3, ATTEMPTED: 1, none: 1 });
});

test("the import also reads LeetCode's own answer, a list of numbers, quoted JSON and plain text", () => {
  const graphql = { data: { userProgressQuestionList: { totalNum: 3, questions: [{ frontendId: "10", questionStatus: "SOLVED" }, { frontendId: "11", questionStatus: "TO_DO" }, { frontendId: "12", questionStatus: "SOLVED" }] } } };
  const a = parseSolvedPaste(JSON.stringify(graphql));
  assert.ok(a.ok);
  assert.deepEqual(a.solved, [10, 12]);

  const b = parseSolvedPaste('[5, 6, "7", 5]');
  assert.ok(b.ok);
  assert.deepEqual(b.solved, [5, 6, 7]);

  const c = parseSolvedPaste(JSON.stringify(JSON.stringify({ leetcodeProgress: [[8, "SOLVED"]] }))); // the console echoes a copied string in quotes
  assert.ok(c.ok);
  assert.deepEqual(c.solved, [8]);

  const d = parseSolvedPaste("404, 2610 and 2145\n1");
  assert.ok(d.ok);
  assert.deepEqual(d.solved, [1, 404, 2145, 2610]);

  const e = parseSolvedPaste("404"); // valid JSON, but a number, not a list
  assert.ok(e.ok);
  assert.deepEqual(e.solved, [404]);
});

test("the import says what is wrong instead of importing nothing silently", () => {
  const none = parseSolvedPaste(JSON.stringify({ leetcodeProgress: [[1, "TO_DO"], [2, "ATTEMPTED"]] }));
  assert.ok(!none.ok);
  assert.match(none.error, /none marked solved \(TO_DO: 1, ATTEMPTED: 1\)/);
  assert.ok(!parseSolvedPaste("   ").ok);
  assert.match((parseSolvedPaste("hello there") as { error: string }).error, /No problem numbers/);
  const range = parseSolvedPaste("[0, 100000, 12]");
  assert.ok(range.ok);
  assert.deepEqual(range.solved, [12], "numbers no problem can have are ignored");
});

test("the snippet asks LeetCode for the signed-in user's progress, in pages, and copies only numbers and statuses", () => {
  assert.match(CONSOLE_SNIPPET, /userProgressQuestionList/);
  assert.match(CONSOLE_SNIPPET, /frontendId questionStatus/);
  assert.match(CONSOLE_SNIPPET, /credentials: "include"/);
  assert.match(CONSOLE_SNIPPET, /skip \+= /, "it pages through the list");
  assert.match(CONSOLE_SNIPPET, /window\.leetcodeProgress = JSON\.stringify\(\{ leetcodeProgress/);
  assert.match(CONSOLE_SNIPPET, /try \{ copy\(window\.leetcodeProgress\)/, "copy() is tried, not assumed: the console only has it before the first await");
  assert.ok(CONSOLE_SNIPPET.includes(`run this one line to copy them:  ${COPY_COMMAND}`), "and the fallback line it tells you to run is the one the panel shows");
  assert.doesNotMatch(CONSOLE_SNIPPET, /LEETCODE_SESSION/, "it never reads or sends the session cookie itself");
});

/* --------------------------------------------- the ledger --------------------------------------------- */

test("the ledger only grows: a number keeps its first source, junk is ignored, the summary counts by source", () => {
  wipe();
  assert.equal(solvedNumbers().size, 0);
  assert.deepEqual(addSolved([1, 2, 3, 3], "import", 1000), { added: 3, total: 3 });
  assert.deepEqual(addSolved([3, 4, 0, -5, 1.5, 100000], "sync", (n) => n * 10), { added: 1, total: 4 }, "3 is known already; the rest is not a problem number");
  assert.deepEqual(solvedEntry(3), { at: 1000, how: "import" });
  assert.deepEqual(solvedEntry(4), { at: 40, how: "sync" });
  assert.equal(solvedEntry(99), null);
  addSolved([5], "swap");
  const s = ledgerSummary();
  assert.deepEqual([s.total, s.byHow.import, s.byHow.sync, s.byHow.swap], [5, 3, 1, 1]);
  assert.deepEqual([...solvedNumbers()].sort((a, b) => a - b), [1, 2, 3, 4, 5]);
  assert.equal(fs.existsSync(files.solved + ".tmp"), false, "no temporary file is left behind");
});

test("a damaged ledger file is read as empty instead of breaking the app", () => {
  wipe();
  fs.writeFileSync(files.solved, "{not json");
  assert.equal(solvedNumbers().size, 0);
  assert.deepEqual(addSolved([7], "import"), { added: 1, total: 1 });
  fs.writeFileSync(files.solved, JSON.stringify({ updated: 1, solved: { "8": { at: 1, how: "import" }, x: { at: 1, how: "import" }, "9": { at: "no", how: "import" }, "10": { at: 1, how: "magic" } } }));
  assert.deepEqual([...solvedNumbers()], [8], "only well-formed entries count");
});

/* ----------------------------------------------- the swap ----------------------------------------------- */

const slug = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, "-");
const POINTS: Record<string, number> = { Easy: 3, Medium: 4, Hard: 5 };
function writeNote(n: number, rows: { num: number; title: string; level: string; status?: string }[]) {
  const total = rows.reduce((s, r) => s + POINTS[r.level], 0);
  fs.writeFileSync(
    path.join(notes, `practice-${n}.md`),
    [
      `# ${n}. Practice ${n}: DSA, ${rows.length} problems, up to medium`,
      "",
      "| # | Problem | Level | Points | Start date | Start time | Status |",
      "|---|---|---|---|---|---|---|",
      ...rows.map((r, i) => `| Q${i + 1} | [${r.num} ${r.title}](https://leetcode.com/problems/${slug(r.title)}/) | ${r.level} | ${POINTS[r.level]} | | | ${r.status ?? "Not started"} |`),
      "",
      `**Practice day: 2026-12-28.** Time box: ${30 * rows.length} minutes in total, ${total} points.`,
    ].join("\n")
  );
}
const ROWS = [
  { num: 404, title: "Sum of Left Leaves", level: "Easy" },
  { num: 2610, title: "Convert an Array Into a 2D Array With Conditions", level: "Medium" },
  { num: 2145, title: "Count the Hidden Sequences", level: "Medium" },
];
const pick = (number: number, title: string, level: string, pattern: string) => ({ number, slug: slug(title), title, level, pattern, curated: false, likes: 3000 });
const writeDraw = (n: number) =>
  fs.writeFileSync(
    files.draws,
    JSON.stringify([
      {
        n,
        kind: "dsa",
        at: new Date().toISOString(),
        seed: 1,
        ceiling: "medium",
        slots: [{ q: "Q1", level: "Easy", pattern: "Trees – BFS", picks: [pick(404, "Sum of Left Leaves", "Easy", "Trees – BFS"), pick(783, "Minimum Distance Between BST Nodes", "Easy", "Trees – BFS"), pick(1379, "Find a Corresponding Node", "Easy", "Trees – BFS")] }],
      },
    ])
  );
const entry = (id: number, tags: string[], over: Record<string, unknown> = {}) => ({ id, slug: `cat-${id}`, title: `Cat ${id}`, level: "Easy", paid: false, likes: 5000, tags, ...over });
const TREE = ["tree", "depth-first-search", "breadth-first-search", "binary-tree"];
const session = (n: number) => parseSession(`practice-${n}.md`, fs.readFileSync(path.join(notes, `practice-${n}.md`), "utf8")) as DsaSession;

test("swap: the problem is remembered as solved and the row takes the next alternate of its draw that is not solved", async () => {
  wipe();
  allDone();
  writeNote(5, ROWS);
  writeDraw(5);
  addSolved([783], "import"); // the first alternate is one you have solved too
  const { swapProblem } = await import("../../lib/practice/practice");
  const r = swapProblem(5, "Q1");
  assert.ok(r.ok, r.ok ? "" : r.error);
  assert.deepEqual(r.swapped, { from: 404, to: { number: 1379, title: "Find a Corresponding Node" } });
  const after = session(5);
  assert.equal(after.kind, "dsa");
  assert.deepEqual(after.items.map((p) => p.number), [1379, 2610, 2145], "only Q1 changed");
  assert.equal(after.items[0].url, "https://leetcode.com/problems/find-a-corresponding-node/");
  assert.deepEqual([after.items[0].status, after.items[0].level, after.items[0].points], ["Not started", "Easy", 3], "the level and the points stay");
  assert.deepEqual(solvedEntry(404)?.how, "swap");
});

test("swap: a started row goes back to Not started, with no start time", async () => {
  wipe();
  allDone();
  writeNote(5, ROWS);
  writeDraw(5);
  const file = path.join(notes, "practice-5.md");
  fs.writeFileSync(file, fs.readFileSync(file, "utf8").replace(/(\| Q1 \|.*?\| Easy \| 3 \|) \| \| Not started \|/, "$1 2026-12-28 | 10:15 | In progress |"));
  assert.equal(session(5).items[0].status, "In progress");
  const { swapProblem } = await import("../../lib/practice/practice");
  assert.ok(swapProblem(5, "Q1").ok);
  const q1 = session(5).items[0];
  assert.deepEqual([q1.status, q1.startDate, q1.startTime], ["Not started", "", ""]);
});

test("swap with no alternate left: LeetCode's saved list gives a free, liked, same-level problem of the same pattern", async () => {
  wipe();
  allDone(); // every problem of the app's own list is Done, so only the saved LeetCode list is left to choose from
  writeNote(5, ROWS); // no draw saved: the row's pattern comes from the list's topic tags
  fs.writeFileSync(
    files.catalogue,
    JSON.stringify({
      at: Date.now(),
      problems: [
        entry(404, TREE),
        entry(7001, TREE),
        entry(7002, TREE, { paid: true }), // premium
        entry(7003, TREE, { level: "Medium" }), // another level: the points would change
        entry(7004, TREE, { likes: 10 }), // nobody likes it
        entry(7005, ["hash-table"]), // another pattern, free and liked: only if the pattern has nothing
        entry(7006, TREE), // solved
      ],
    })
  );
  addSolved([7006], "import");
  const { swapProblem } = await import("../../lib/practice/practice");
  const r = swapProblem(5, "Q1");
  assert.ok(r.ok, r.ok ? "" : r.error);
  assert.equal(r.swapped.to.number, 7001);
  assert.equal(session(5).items[0].slug, "cat-7001");
});

test("swap with nothing left: the problem is still remembered as solved and the note stays as it was", async () => {
  wipe();
  allDone();
  writeNote(5, ROWS);
  const before = fs.readFileSync(path.join(notes, "practice-5.md"), "utf8");
  const { swapProblem } = await import("../../lib/practice/practice");
  const r = swapProblem(5, "Q1");
  assert.ok(!r.ok);
  assert.equal(r.code, 409);
  assert.match(r.error, /Remembered 404 as solved, but no unsolved Easy problem is left/);
  assert.equal(fs.readFileSync(path.join(notes, "practice-5.md"), "utf8"), before);
  assert.equal(solvedEntry(404)?.how, "swap");
});

test("swap refuses a finished problem, a missing row, and a session that is not DSA; nothing is remembered then", async () => {
  wipe();
  allDone();
  writeNote(5, [{ ...ROWS[0], status: "Solved" }, ROWS[1], ROWS[2]]);
  writeDraw(5);
  const { swapProblem } = await import("../../lib/practice/practice");
  const done = swapProblem(5, "Q1");
  assert.ok(!done.ok);
  assert.equal(done.code, 409);
  assert.match(done.error, /already solved/);
  const missing = swapProblem(5, "Q9");
  assert.ok(!missing.ok);
  assert.equal(missing.code, 404);
  assert.ok(!swapProblem(99, "Q1").ok);
  assert.equal(solvedNumbers().size, 0);

  fs.writeFileSync(path.join(notes, "practice-6.md"), ["# 6. Practice 6: LLD, 1 design problem, easy", "", "| # | Task | Level | Points | Start date | Start time | Status |", "|---|---|---|---|---|---|---|", "| Q1 | Ferry crew rostering | Easy | 3 | | | Not started |", "", "**Practice day: 2026-12-28.** Time box: 30 minutes in total, 3 points."].join("\n"));
  const design = swapProblem(6, "Q1");
  assert.ok(!design.ok);
  assert.equal(design.code, 400);
});

test("the browser gets each DSA row you solved before flagged, but not the ones the sync saw, and nothing else changes", async () => {
  wipe();
  writeNote(5, ROWS);
  addSolved([404], "import");
  addSolved([2610], "sync"); // seen by the sync: you solved it on LeetCode just now, so it stays credited to the session
  addSolved([2145], "swap");
  const { browserSessions, getSessions } = await import("../../lib/practice/practice");
  const [s5] = browserSessions(getSessions());
  assert.equal(s5.kind, "dsa");
  assert.deepEqual(s5.items.map((p) => [p.number, p.solvedBefore ?? false]), [[404, true], [2610, false], [2145, true]]);
  wipe();
  writeNote(5, ROWS);
  assert.ok(browserSessions(getSessions())[0].kind === "dsa" && !("solvedBefore" in (browserSessions(getSessions())[0] as { items: object[] }).items[0]), "an empty ledger flags nothing");
});

test("the ledger remembers when it first handed a problem to the tracker, and keeps that time", () => {
  wipe();
  addSolved([1, 2, 3], "import");
  assert.deepEqual(handoverList().sort((a, b) => a[0] - b[0]), [[1, 0], [2, 0], [3, 0]], "never handed over: 0");
  assert.equal(markTracked([2, 3, 99], 5000), 2, "99 is not in the ledger");
  assert.equal(markTracked([2], 9000), 0, "the first time stays");
  addSolved([4], "sync");
  assert.deepEqual(handoverList().sort((a, b) => a[0] - b[0]), [[1, 0], [2, 5000], [3, 5000], [4, 0]], "adding more does not undo the time");
  assert.equal(solvedEntry(2)?.tracked, 5000);
  assert.equal(solvedEntry(1)?.tracked, undefined);
});

test("an old 'tracked: true' flag is ignored: it was set when nothing had been kept", () => {
  wipe();
  fs.writeFileSync(files.solved, JSON.stringify({ updated: 1, solved: { "7": { at: 1, how: "import", tracked: true }, "8": { at: 1, how: "import", tracked: 1234 } } }));
  assert.deepEqual(handoverList().sort((a, b) => a[0] - b[0]), [[7, 0], [8, 1234]]);
});

test("the tracker rule: a To do problem becomes Done; a handover another tab wiped is repaired; a change you made is not undone", () => {
  assert.equal(needsDone(undefined), true, "no entry yet: To do");
  assert.equal(needsDone({ status: "TODO" }), true);
  assert.equal(needsDone({ status: "ATTEMPTED", touched: 50 }), true, "never handed over: even a touched one");
  assert.equal(needsDone({ status: "DONE" }), false);
  assert.equal(needsDone({ status: "LEARNING" }), false, "a state you chose");
  // handed over at 1000
  assert.equal(needsDone(undefined, 1000), true, "wiped by an older save: back to nothing");
  assert.equal(needsDone({ status: "TODO", touched: 900 }, 1000), true, "touched before the handover: the wipe took it back");
  assert.equal(needsDone({ status: "TODO", touched: 1000 }, 1000), true);
  assert.equal(needsDone({ status: "TODO", touched: 1001 }, 1000), false, "you set it to To do after the handover: respected");
  assert.equal(needsDone({ status: "ATTEMPTED", touched: 5000 }, 1000), false);
  assert.equal(needsDone({ status: "DONE", touched: 5000 }, 1000), false);
});

test("a row you solved before is not credited to the session by the tracker's Done; any other row is", async () => {
  const { effectiveStatus } = await import("../../components/practice/shared");
  const base = { q: "Q1", title: "T", level: "Easy" as const, points: 3, startDate: "", startTime: "", status: "Not started" as const, number: 404, url: "", slug: "t" };
  assert.equal(effectiveStatus(base, "DONE"), "Solved", "solved on LeetCode during the session");
  assert.equal(effectiveStatus({ ...base, solvedBefore: true }, "DONE"), "Not started", "solved before it");
  assert.equal(effectiveStatus({ ...base, solvedBefore: true, status: "In progress" }, "DONE"), "In progress");
  assert.equal(effectiveStatus({ ...base, solvedBefore: true, status: "Solved" }, undefined), "Solved", "the note stays the record: you can still mark it Solved yourself");
});

/* --------------------------------------- the draw never picks a solved problem --------------------------------------- */

test("the draw script never picks a problem of the ledger, and says how many it knows", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "draw-solved-"));
  try {
    const problems: unknown[] = [];
    let id = 5000;
    for (const tags of [["trie"], ["union-find"], ["segment-tree"], ["topological-sort"], ["monotonic-stack"], ["heap-priority-queue"], ["backtracking"], ["design"]]) for (const level of ["Easy", "Medium", "Hard"]) for (let i = 0; i < 4; i++) problems.push(entry(id++, tags, { level, likes: 3000 + i }));
    fs.writeFileSync(path.join(dir, "catalogue.json"), JSON.stringify({ at: Date.now(), problems }));
    fs.writeFileSync(path.join(dir, "progress.json"), JSON.stringify({ progress: {} }));
    const ledgerFile = path.join(dir, "solved.json");
    const run = () => {
      const r = spawnSync(process.execPath, ["scripts/practice-tools.mjs", "pool", "--kind", "dsa", "--count", "4", "--seed", "3"], {
        cwd: process.cwd(),
        env: { ...process.env, PRACTICE_NOTES_DIR: dir, PRACTICE_DRAW_FILE: path.join(dir, "draws.json"), PRACTICE_CATALOGUE_FILE: path.join(dir, "catalogue.json"), PRACTICE_PROGRESS_FILE: path.join(dir, "progress.json"), LEETCODE_SOLVED_FILE: ledgerFile },
        encoding: "utf8",
        timeout: 90_000,
      });
      const draw = JSON.parse(fs.readFileSync(path.join(dir, "draws.json"), "utf8"))[0] as { slots: { picks: { number: number }[] }[] };
      return { out: `${r.stdout}${r.stderr}`, code: r.status, numbers: draw.slots.flatMap((s) => s.picks.map((p) => p.number)) };
    };

    const first = run();
    assert.equal(first.code, 0, first.out);
    assert.match(first.out, /SOLVED LEDGER: 0 problems/);
    assert.match(first.out, /never imported/, "an empty ledger tells the writer to mention the import");
    assert.ok(first.numbers.length >= 4);

    // everything the first draw offered (the picks and their alternates) is now known solved: the same seed must draw other problems
    fs.writeFileSync(ledgerFile, JSON.stringify({ updated: 1, solved: Object.fromEntries(first.numbers.map((n) => [String(n), { at: 1, how: "import" }])) }));
    const second = run();
    assert.equal(second.code, 0, second.out);
    assert.match(second.out, new RegExp(`SOLVED LEDGER: ${new Set(first.numbers).size} problems`));
    assert.ok(second.numbers.length >= 4, "there is still enough to draw");
    assert.deepEqual(second.numbers.filter((n) => first.numbers.includes(n)), [], "no pick or alternate is a solved problem");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
