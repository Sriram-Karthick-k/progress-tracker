import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { MAX_ATTEMPTS, MAX_SQL_CHARS, deleteAnswers, drafts, importDrafts, readAnswers, recordAttempt, saveDraft } from "../../lib/practice/practiceAnswers";

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "answers-"));
const done = (dir: string) => fs.rmSync(dir, { recursive: true, force: true });
const fileOf = (dir: string, n: number) => path.join(dir, `answers-${n}.json`);
const T = (s: string) => new Date(s);

test("a saved query is read back, per task, and the file is plain JSON in the folder", () => {
  const dir = tmp();
  try {
    saveDraft(6, "Q1", "SELECT 1", dir, T("2026-12-15T10:00:00Z"));
    saveDraft(6, "q2", "SELECT 2", dir, T("2026-12-15T10:01:00Z"));
    assert.deepEqual(drafts(6, dir), { Q1: "SELECT 1", Q2: "SELECT 2" }); // task names are normalised
    const raw = JSON.parse(fs.readFileSync(fileOf(dir, 6), "utf8"));
    assert.equal(raw.session, 6);
    assert.equal(raw.tasks.Q1.updatedAt, "2026-12-15T10:00:00.000Z");
    assert.deepEqual(drafts(7, dir), {}, "another session has nothing");
  } finally {
    done(dir);
  }
});

test("saving the same text again does not touch the file; clearing the editor is saved", () => {
  const dir = tmp();
  try {
    saveDraft(6, "Q1", "SELECT 1", dir, T("2026-12-15T10:00:00Z"));
    const before = fs.statSync(fileOf(dir, 6)).mtimeMs;
    saveDraft(6, "Q1", "SELECT 1", dir, T("2026-12-15T11:00:00Z"));
    assert.equal(readAnswers(6, dir).tasks.Q1.updatedAt, "2026-12-15T10:00:00.000Z");
    assert.equal(fs.statSync(fileOf(dir, 6)).mtimeMs, before);
    saveDraft(6, "Q1", "", dir);
    assert.deepEqual(drafts(6, dir), {}, "an empty editor is an empty draft");
  } finally {
    done(dir);
  }
});

test("every run and submit is kept in order, with how it went, and the draft follows what was run", () => {
  const dir = tmp();
  try {
    recordAttempt(6, "Q7", { action: "run", sql: "SELECT a", ok: false, message: "2 rows missing", error: null, ms: 12 }, dir, T("2026-12-15T10:00:00Z"));
    recordAttempt(6, "Q7", { action: "run", sql: "SELEC", ok: null, message: "", error: "You have an error in your SQL syntax", ms: 3 }, dir, T("2026-12-15T10:01:00Z"));
    recordAttempt(6, "Q7", { action: "submit", sql: "SELECT b", ok: true, message: "Correct", error: null, ms: 9 }, dir, T("2026-12-15T10:02:00Z"));
    const t = readAnswers(6, dir).tasks.Q7;
    assert.deepEqual(t.attempts.map((a) => [a.action, a.ok]), [["run", false], ["run", null], ["submit", true]]);
    assert.equal(t.attempts[1].error, "You have an error in your SQL syntax");
    assert.equal(t.attempts[2].at, "2026-12-15T10:02:00.000Z");
    assert.equal(t.draft, "SELECT b");
    saveDraft(6, "Q7", "SELECT c", dir);
    assert.equal(readAnswers(6, dir).tasks.Q7.attempts.length, 3, "editing the draft never rewrites the history");
  } finally {
    done(dir);
  }
});

test("past the cap the oldest attempts go first", () => {
  const dir = tmp();
  try {
    for (let i = 0; i < MAX_ATTEMPTS + 3; i++) recordAttempt(6, "Q1", { action: "run", sql: `SELECT ${i}`, ok: false, message: "", error: null, ms: 1 }, dir);
    const a = readAnswers(6, dir).tasks.Q1.attempts;
    assert.equal(a.length, MAX_ATTEMPTS);
    assert.equal(a[0].sql, "SELECT 3");
    assert.equal(a[a.length - 1].sql, `SELECT ${MAX_ATTEMPTS + 2}`);
  } finally {
    done(dir);
  }
});

test("queries from the browser fill only the tasks that have none, blanks are ignored", () => {
  const dir = tmp();
  try {
    saveDraft(6, "Q2", "kept in the file", dir);
    const merged = importDrafts(6, { Q1: "from the browser", Q2: "older browser copy", Q3: "   " }, dir);
    assert.deepEqual(merged, { Q1: "from the browser", Q2: "kept in the file" });
    assert.deepEqual(drafts(6, dir), merged);
    assert.deepEqual(importDrafts(6, { Q1: "again" }, dir), merged, "a second import changes nothing");
  } finally {
    done(dir);
  }
});

test("a very long query is cut to the limit instead of growing the file", () => {
  const dir = tmp();
  try {
    saveDraft(6, "Q1", "x".repeat(MAX_SQL_CHARS + 500), dir);
    assert.equal(drafts(6, dir).Q1.length, MAX_SQL_CHARS);
  } finally {
    done(dir);
  }
});

test("a file with the wrong shape reads as far as it can; a file that is not JSON is set aside, not overwritten", () => {
  const dir = tmp();
  try {
    fs.writeFileSync(fileOf(dir, 6), JSON.stringify({ session: 6, tasks: { Q1: { draft: 5, attempts: [{ sql: "SELECT 1", ok: "yes", ms: "slow" }, "junk", { nope: 1 }] }, Q2: "bad" } }));
    const a = readAnswers(6, dir);
    assert.equal(a.tasks.Q1.draft, "");
    assert.deepEqual(a.tasks.Q1.attempts, [{ at: "", action: "run", sql: "SELECT 1", ok: null, message: "", error: null, ms: 0 }]);
    assert.deepEqual(a.tasks.Q2, { draft: "", scene: "", updatedAt: "", attempts: [], reviews: [] });

    fs.writeFileSync(fileOf(dir, 8), "{ not json");
    assert.deepEqual(readAnswers(8, dir), { session: 8, tasks: {} });
    saveDraft(8, "Q1", "SELECT 1", dir);
    const kept = fs.readdirSync(dir).filter((f) => f.startsWith("answers-8.unreadable-"));
    assert.equal(kept.length, 1);
    assert.equal(fs.readFileSync(path.join(dir, kept[0]), "utf8"), "{ not json", "the unreadable file is still there, untouched");
  } finally {
    done(dir);
  }
});

test("deleting a session removes its answers and nothing else", () => {
  const dir = tmp();
  try {
    saveDraft(6, "Q1", "SELECT 6", dir);
    saveDraft(7, "Q1", "SELECT 7", dir);
    deleteAnswers(6, dir);
    deleteAnswers(99, dir); // nothing there: fine
    assert.deepEqual(drafts(6, dir), {});
    assert.deepEqual(drafts(7, dir), { Q1: "SELECT 7" });
    assert.deepEqual(fs.readdirSync(dir), ["answers-7.json"], "no temp files are left behind");
  } finally {
    done(dir);
  }
});
