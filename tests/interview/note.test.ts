import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { deleteReportNote, renderReportNote, reportNote, writeReportNote } from "../../lib/interviewNote";
import { buildLoopReport } from "../../lib/interviewReport";
import { verdictFor, type Loop, type Round } from "../../lib/interviewTypes";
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
  assert.match(md, /^# 7\. Interview 7: DSA/m);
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
  const made = reportNote(doneLoop());
  assert.equal(made?.file, "interview-7.md");
});

test("the note is written under interviews/ in one step, and written again it is replaced", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "interview-note-"));
  try {
    const file = writeReportNote(doneLoop(), root);
    assert.equal(file, path.join(root, "interviews", "interview-7.md"));
    assert.ok(fs.readFileSync(file!, "utf8").includes("# 7. Interview 7"));
    assert.deepEqual(fs.readdirSync(path.join(root, "interviews")).filter((f) => f.endsWith(".tmp")), []);

    const again = doneLoop();
    again.report = { ...again.report!, summary: "Changed words." };
    writeReportNote(again, root);
    assert.match(fs.readFileSync(file!, "utf8"), /Changed words\./);

    assert.equal(writeReportNote(doneLoop({ saveToNotebook: false }), root), null);
    assert.ok(fs.existsSync(file!), "turning the setting off later does not delete what was written (deleting the interview does)");

    assert.equal(deleteReportNote(7, root), true);
    assert.equal(fs.existsSync(file!), false);
    assert.equal(deleteReportNote(7, root), false);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
