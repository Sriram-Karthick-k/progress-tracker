import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { deleteReportNote, noteFolder, renderReportNote, renderRoundNote, reportNote, writeReportNote } from "../../lib/interview/interviewNote";
import { buildLoopReport } from "../../lib/interview/interviewReport";
import { verdictFor, type Loop, type Round } from "../../lib/interview/interviewTypes";
import { NOW, makeLoop, makeRound, turn } from "./fixtures";

const SECRET = "ZEBRA-TRANSCRIPT-LINE should never reach the note";

function doneLoop(over: Partial<Loop["settings"]> = {}): Loop {
  const dsa: Round = makeRound(0, "dsa", {
    status: "done",
    analysis: "done",
    topic: { kind: "problem", ref: "133", title: "133. Clone Graph", hints: [] },
    hintsUsed: 1,
    turns: [turn(0, "interviewer", 0, 4000, "Hello"), turn(1, "me", 5000, 9000, `um, I think a hash map works. ${SECRET}`, { audio: "r0-t1.wav" })],
    affect: [{ k: 1, label: "uncertain", valence: -0.2, arousal: 0.4, certainty: 0.6, evidence: ["I think a hash map works"], context: "right after the question", override: null }],
    score: {
      dimensions: [
        { key: "approach", label: "Approach before code", score: 4, evidence: [{ k: 1, quote: "a hash map works" }], comment: "Named a plan first." },
        { key: "complexity", label: "Complexity analysis", score: 2, evidence: [], comment: "Never stated the cost." },
      ],
      overall: 68,
      verdict: verdictFor(68),
      strengths: ["Clear plan"],
      improvements: ["State the complexity"],
      actions: ["Say the complexity out loud"],
    },
  });
  const loop = makeLoop([dsa], { n: 7, status: "done", preset: "dsa", finishedAt: NOW, settings: { ...makeLoop([]).settings, ...over } });
  const report = buildLoopReport({
    rounds: loop.rounds,
    summary: {
      kind: "loop-summary",
      summary: "A calm round with a clear plan.",
      actions: ["Say the complexity out loud", "Dry-run one example", "Ask about limits first"],
      emotionNotes: [],
      moments: [{ round: 0, k: 1, label: "uncertain", quote: "I think a hash map works", context: "right after the question", tip: "Say it as a decision, not a guess." }],
    },
    model: "sonnet",
    now: NOW,
  });
  return { ...loop, report };
}

test("the note holds the scores, the delivery table and the emotion moments with their quotes", () => {
  const md = renderReportNote(doneLoop());
  assert.match(md, /^# Interview 7: Report$/m);
  assert.match(md, /\*\*\d{4}-\d{2}-\d{2}, DSA\.\*\*/);
  assert.match(md, /A calm round with a clear plan\./);
  assert.match(md, /\b68\b/);
  assert.match(md, /Lean hire/);
  assert.match(md, /133\. Clone Graph/);
  assert.match(md, /Approach before code \| 4/);
  assert.match(md, /Complexity analysis \| 2/);
  assert.match(md, /\| Pace/);
  assert.match(md, /Fillers per 100 words \(approximate\)/);
  assert.match(md, /"I think a hash map works"/);
  assert.match(md, /Say it as a decision, not a guess\./);
  assert.match(md, /Say the complexity out loud/);
});

test("the note has no full transcript and no audio path", () => {
  const md = renderReportNote(doneLoop());
  assert.ok(!md.includes("ZEBRA-TRANSCRIPT-LINE"));
  assert.ok(!/\.wav|audio/i.test(md));
  assert.ok(!md.includes("Hello")); // the interviewer's lines are not copied either
});

test("a pipe in a quote does not break the tables", () => {
  const loop = doneLoop();
  loop.rounds[0].score!.dimensions[0].comment = "Good | but short";
  const md = renderReportNote(loop);
  assert.match(md, /Good \\\| but short/);
});

test("nothing is made when the setting is off, or when there is no report yet", () => {
  assert.equal(reportNote(doneLoop({ saveToNotebook: false })), null);
  assert.equal(reportNote({ ...doneLoop(), report: null }), null);
  assert.equal(reportNote({ ...doneLoop(), report: null }, { force: true }), null);
  const made = reportNote(doneLoop());
  assert.equal(made?.folder, "interview-007");
  assert.deepEqual(made?.files.map((f) => f.file), ["report.md", "round-1-dsa.md"]);
});

test("asking for it by hand writes the note even when the setting is off", () => {
  const made = reportNote(doneLoop({ saveToNotebook: false }), { force: true });
  assert.equal(made?.folder, "interview-007");
});

test("the folder is zero-padded so the Notebook sorts interview-009 before interview-010", () => {
  assert.equal(noteFolder(9), "interview-009");
  assert.equal(noteFolder(10), "interview-010");
  assert.equal(noteFolder(1234), "interview-1234");
  assert.ok(noteFolder(9) < noteFolder(10));
});

test("every interview gets its own folder holding the report and a file per round, replaced when written again", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "interview-note-"));
  try {
    const dir = writeReportNote(doneLoop(), root);
    assert.equal(dir, path.join(root, "interviews", "interview-007"));
    assert.deepEqual(fs.readdirSync(dir!).sort(), ["report.md", "round-1-dsa.md"]);
    assert.ok(fs.readFileSync(path.join(dir!, "report.md"), "utf8").includes("# Interview 7: Report"));
    assert.deepEqual(fs.readdirSync(dir!).filter((f) => f.endsWith(".tmp")), []);

    const again = doneLoop();
    again.report = { ...again.report!, summary: "Changed words." };
    writeReportNote(again, root);
    assert.match(fs.readFileSync(path.join(dir!, "report.md"), "utf8"), /Changed words\./);

    assert.equal(writeReportNote(doneLoop({ saveToNotebook: false }), root), null);
    assert.ok(fs.existsSync(path.join(dir!, "report.md")), "turning the setting off later does not delete what was written (deleting the interview does)");
    assert.equal(writeReportNote(doneLoop({ saveToNotebook: false }), root, { force: true }), dir);

    assert.equal(deleteReportNote(7, root), true);
    assert.equal(fs.existsSync(dir!), false, "the whole folder goes");
    assert.equal(deleteReportNote(7, root), false);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("the single file of the older layout goes once the folder is written, and with the interview", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "interview-note-"));
  try {
    const old = path.join(root, "interviews", "interview-7.md");
    const other = path.join(root, "interviews", "interview-8.md");
    fs.mkdirSync(path.dirname(old), { recursive: true });
    fs.writeFileSync(old, "# 7. Interview 7: old\n");
    fs.writeFileSync(other, "# 8. another interview\n");
    writeReportNote(doneLoop(), root);
    assert.equal(fs.existsSync(old), false);
    assert.ok(fs.existsSync(other), "another interview's file is not touched");
    assert.ok(fs.existsSync(path.join(root, "interviews", "interview-007", "report.md")));

    fs.writeFileSync(old, "# 7. Interview 7: old\n");
    assert.equal(deleteReportNote(7, root), true);
    assert.equal(fs.existsSync(old), false);
    assert.ok(fs.existsSync(other));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------------------------------------
// What I made in each round

const SCENARIO = "Design a parking lot with several levels and a payment kiosk.";
const BOARD = JSON.stringify({ elements: [{ id: "a", type: "rectangle", x: 0, y: 0, width: 100, height: 50, boundElements: [] }, { id: "b", type: "text", x: 5, y: 5, text: "API", containerId: "a" }] });

function workLoop(): Loop {
  const base = doneLoop();
  const dsa = base.rounds[0];
  dsa.workspace = { kind: "code", language: "java", content: "class Solution {\n  // uses ```fences``` in a comment\n  int go() { return 1; }\n}", snapshots: [] };
  const lld: Round = makeRound(1, "lld", {
    status: "done",
    topic: { kind: "resource", ref: "lld:parking", title: "Parking lot", hints: [] },
    brief: `Parking lot.\nLLD\nPrepared scenario (say it in your own words): ${SCENARIO}\nTopics from the candidate's own study list that this exercises: Strategy.\nWhat a good answer shows: clean seams.`,
    workspace: { kind: "text", language: null, content: "# Requirements\n- park a car\n\n## Classes\n```mermaid\nclassDiagram\n  class Lot\n  Lot --> Level\n```\n# not a heading in a fence?", snapshots: [] },
  });
  const hld: Round = makeRound(2, "hld", {
    status: "done",
    topic: { kind: "resource", ref: "hld:feed", title: "A news feed", hints: [] },
    brief: "No question was prepared. Invent one yourself.",
    workspace: { kind: "canvas", language: null, content: BOARD, text: "# Numbers\n10M users", snapshots: [] },
  });
  const fin: Round = makeRound(3, "final", { status: "done", topic: { kind: "free", ref: null, title: "Your projects", hints: [] } });
  return { ...base, rounds: [dsa, lld, hld, fin] };
}

test("a design round and a coding round each get their own file, the closing talk none", () => {
  const made = reportNote(workLoop());
  assert.deepEqual(made?.files.map((f) => f.file), ["report.md", "round-1-dsa.md", "round-2-lld.md", "round-3-hld.md"]);
});

test("the coding round's file holds the question and the code in a fence that backticks in the code cannot close", () => {
  const md = renderRoundNote(workLoop(), workLoop().rounds[0])!;
  assert.match(md, /^# Round 1: DSA, 133\. Clone Graph$/m);
  assert.match(md, /^## Question$/m);
  assert.match(md, /^## Your code$/m);
  assert.match(md, /^````java\nclass Solution \{/m, "four backticks around code that holds three");
  assert.match(md, /int go\(\) \{ return 1; \}/);
  assert.match(md, /\[report\]\(\/notebook\/interviews\/interview-007\/report\)/);
  assert.ok(!md.includes("ZEBRA-TRANSCRIPT-LINE"));
});

test("an empty editor is said plainly", () => {
  const loop = doneLoop();
  const md = renderRoundNote(loop, loop.rounds[0])!;
  assert.match(md, /Nothing was written in the editor\./);
  assert.match(md, /133\. Clone Graph/);
});

test("the design round's file holds the scenario, the notes with their headings stepped down, and the diagram kept", () => {
  const loop = workLoop();
  const md = renderRoundNote(loop, loop.rounds[1])!;
  assert.match(md, /^# Round 2: LLD, Parking lot$/m);
  assert.ok(md.includes(SCENARIO));
  assert.ok(!md.includes("What a good answer shows"), "the interviewer's hidden marking notes are not copied");
  assert.equal(md.match(/^# /gm)?.length, 1, "only the note's own title is a top heading");
  assert.match(md, /^### Requirements$/m);
  assert.match(md, /^#### Classes$/m);
  assert.match(md, /^```mermaid\nclassDiagram\n {2}class Lot/m);
});

test("the whiteboard goes in as an excalidraw block the Notebook draws, with the notes under it", () => {
  const loop = workLoop();
  const md = renderRoundNote(loop, loop.rounds[2])!;
  const block = /```excalidraw\n([^\n]+)\n```/.exec(md);
  assert.ok(block, "an excalidraw fence");
  assert.equal(JSON.parse(block![1]).elements.length, 2);
  assert.match(md, /^## Your notes$/m);
  assert.match(md, /^### Numbers$/m);
  assert.match(md, /10M users/);
  assert.match(md, /made this question up as they went/, "no prepared scenario is said, not left blank");
});

test("a board too big for a note is left out of it, with a pointer to the report", () => {
  const loop = workLoop();
  const many = Array.from({ length: 4000 }, (_, i) => ({ id: "e" + i, type: "rectangle", x: i, y: i, width: 10, height: 10, strokeColor: "#1e1e1e", backgroundColor: "transparent", seed: 123456 + i }));
  loop.rounds[2].workspace.content = JSON.stringify({ elements: many });
  const md = renderRoundNote(loop, loop.rounds[2])!;
  assert.ok(!md.includes("```excalidraw"));
  assert.match(md, /4000 shapes, too many to keep in a note/);
});

test("an empty board is said plainly, and the report lists each round's work with a link", () => {
  const loop = workLoop();
  loop.rounds[2].workspace = { kind: "canvas", language: null, content: JSON.stringify({ elements: [] }), text: "", snapshots: [] };
  assert.match(renderRoundNote(loop, loop.rounds[2])!, /Nothing was drawn\./);
  const md = renderReportNote(loop);
  assert.match(md, /^## Your work$/m);
  assert.match(md, /\[Round 1: DSA, 133\. Clone Graph\]\(\/notebook\/interviews\/interview-007\/round-1-dsa\): code in java\./);
  assert.match(md, /\[Round 2: LLD, Parking lot\]\(\/notebook\/interviews\/interview-007\/round-2-lld\): design notes and a class diagram\./);
  assert.match(md, /Round 3: HLD, A news feed\]\(\/notebook\/interviews\/interview-007\/round-3-hld\): nothing was written\./);
  assert.ok(!/round-4/.test(md));
});

test("a round file that is no longer wanted is removed when the folder is written again", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "interview-note-"));
  try {
    const dir = writeReportNote(workLoop(), root)!;
    assert.deepEqual(fs.readdirSync(dir).sort(), ["report.md", "round-1-dsa.md", "round-2-lld.md", "round-3-hld.md"]);
    const fewer = workLoop();
    fewer.rounds[2].status = "skipped";
    writeReportNote(fewer, root);
    assert.deepEqual(fs.readdirSync(dir).sort(), ["report.md", "round-1-dsa.md", "round-2-lld.md"]);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
