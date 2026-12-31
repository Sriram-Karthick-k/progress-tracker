import { test } from "node:test";
import assert from "node:assert/strict";
import { EMPTY_SETUP, SETUP_STEPS, STEP_LABEL, applySetupLine, foldSetup } from "../../lib/voice/voiceSetupParse";

test("a STEP line sets the step, the percentage and the message", () => {
  const p = applySetupLine(EMPTY_SETUP, "STEP packages 22 Installing faster-whisper");
  assert.equal(p.step, "packages");
  assert.equal(p.pct, 22);
  assert.equal(p.message, "Installing faster-whisper");
  assert.equal(p.error, null);
});

test("the four steps of the setup, in order, each with a label for the page", () => {
  assert.deepEqual([...SETUP_STEPS], ["environment", "packages", "models", "benchmark", "done"]);
  for (const s of SETUP_STEPS) assert.ok(STEP_LABEL[s].length > 3, s);
});

test("a whole run maps to the steps and a percentage that only goes up", () => {
  const lines = [
    "STEP environment 2 Looking for Python",
    "Python 3.13.1",
    "STEP environment 8 Creating the environment",
    "STEP packages 12 Installing the packages",
    "Collecting faster-whisper==1.2.1",
    "STEP packages 40 Installing the packages",
    "STEP models 45 Downloading the speech models",
    "STEP models 70 Downloading the speech models",
    "STEP models 60 a late line from a second download", // out of order: the bar does not go back
    "STEP benchmark 92 Measuring speed",
    "STEP done 100 Ready",
  ];
  const seen: number[] = [];
  let p = EMPTY_SETUP;
  for (const l of lines) {
    p = applySetupLine(p, l);
    seen.push(p.pct);
  }
  assert.deepEqual(seen, [2, 2, 8, 12, 12, 40, 45, 70, 70, 92, 100]);
  assert.equal(p.step, "done");
  assert.equal(p.error, null);
});

test("other lines go to the log, which keeps only the last lines, cut short, without colour codes", () => {
  let p = EMPTY_SETUP;
  for (let i = 0; i < 60; i++) p = applySetupLine(p, `\u001b[32mline ${i}\u001b[0m ${"x".repeat(300)}`);
  assert.equal(p.log.length, 40);
  assert.ok(p.log[39].startsWith("line 59"));
  assert.ok(p.log.every((l) => l.length <= 200 && !l.includes("\u001b")));
  assert.equal(p.step, null);
});

test("an ERROR line becomes a plain message and keeps the step it happened in", () => {
  let p = applySetupLine(EMPTY_SETUP, "STEP models 50 Downloading");
  p = applySetupLine(p, "ERROR  The download stopped. Check the internet connection and press Set up again.  ");
  assert.equal(p.error, "The download stopped. Check the internet connection and press Set up again.");
  assert.equal(p.step, "models");
});

test("broken STEP lines are only logged, never crash the parser", () => {
  for (const bad of ["STEP", "STEP models", "STEP models abc hi", "STEP nonsense 10 hi", "STEP models 250 hi", "step models 10 hi"]) {
    const p = applySetupLine(EMPTY_SETUP, bad);
    assert.ok(p.pct >= 0 && p.pct <= 100, bad);
  }
  assert.equal(applySetupLine(EMPTY_SETUP, "STEP models 250 too much").pct, 100); // clamped, not dropped
  assert.equal(applySetupLine(EMPTY_SETUP, "STEP nonsense 10 hi").step, null);
});

test("foldSetup reads a whole output at once, and blank lines change nothing", () => {
  const p = foldSetup("STEP environment 5 a\r\n\r\nSTEP packages 30 b\nERROR pip could not reach the internet.\n");
  assert.equal(p.step, "packages");
  assert.equal(p.pct, 30);
  assert.equal(p.error, "pip could not reach the internet.");
});
