import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { HIDDEN_TITLE, createStore, summarize, type Store } from "../../lib/interview/interview";
import { DEFAULT_SETTINGS, EMPTY_PROFILE, SNAPSHOTS_MAX, SNAPSHOT_CHARS_MAX, type Loop } from "../../lib/interview/interviewTypes";
import { makeLoop, makeRound } from "./fixtures";

let dir = "";
let store: Store;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "interview-store-"));
  store = createStore(dir);
});
afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

const draft = (over: Partial<Loop> = {}) => store.createLoop(makeLoop([makeRound(0, "dsa"), makeRound(1, "hld")], over));

test("create gives the next number; numbers are never reused after a delete", () => {
  const a = draft();
  const b = draft();
  assert.deepEqual([a.n, b.n], [1, 2]);
  assert.equal(store.deleteLoop(2), true);
  const c = draft();
  assert.equal(c.n, 3); // 2 is not handed out again
  assert.equal(store.deleteLoop(3), true);
  assert.equal(createStore(dir).createLoop(makeLoop([makeRound(0)])).n, 4); // also after a restart
});

test("create stamps the schema version and writes session.json", () => {
  const a = draft();
  assert.equal(a.v, 1);
  assert.ok(fs.existsSync(path.join(dir, "1", "session.json")));
  assert.deepEqual(store.readLoop(1), a);
});

test("an atomic write leaves no temp file, and a failed write keeps the old file", () => {
  const a = draft();
  store.writeLoop({ ...a, status: "ready" });
  assert.deepEqual(fs.readdirSync(path.join(dir, "1")).filter((f) => f.endsWith(".tmp")), []);

  const bad = { ...a, status: "live", report: { overall: BigInt(1) } } as unknown as Loop; // JSON.stringify throws
  assert.throws(() => store.writeLoop(bad));
  assert.equal(store.readLoop(1)?.status, "ready"); // untouched
  assert.deepEqual(fs.readdirSync(path.join(dir, "1")).filter((f) => f.endsWith(".tmp")), []);
});

test("a corrupt or missing session reads as null and is skipped by the list", () => {
  draft();
  fs.mkdirSync(path.join(dir, "9"));
  fs.writeFileSync(path.join(dir, "9", "session.json"), "{ not json");
  assert.equal(store.readLoop(9), null);
  assert.equal(store.readLoop(42), null);
  assert.deepEqual(store.listLoops().map((l) => l.n), [1]);
});

test("the public view strips the brief and the title of an unfinished blind round", () => {
  const blind = makeRound(0, "dsa", { topic: { kind: "problem", ref: "p-lc42", title: "Trapping Rain Water", hints: ["trapping rain water", "two pointers"] }, brief: "use two pointers" });
  const design = makeRound(1, "hld", { topic: { kind: "resource", ref: "r-hld-url", title: "URL shortener", hints: ["hashing"] }, brief: "expect sharding" });
  const loop = store.createLoop(makeLoop([blind, design], { status: "live" }));
  const pub = store.publicLoop(loop);
  assert.equal("brief" in pub.rounds[0], false);
  assert.equal(pub.rounds[0].topic.title, null);
  assert.equal(pub.rounds[0].topic.ref, null);
  assert.deepEqual(pub.rounds[0].topic.hints, []);
  assert.equal(pub.rounds[1].topic.title, "URL shortener"); // only blind DSA rounds are hidden
  assert.equal("brief" in pub.rounds[1], false);
  assert.equal(loop.rounds[0].brief, "use two pointers"); // the stored copy is untouched
});

test("a blind round shows its title once it has finished; the brief only once the loop is done", () => {
  const finished = makeRound(0, "dsa", { status: "break", topic: { kind: "problem", ref: "p-lc42", title: "Trapping Rain Water", hints: ["x"] }, brief: "use two pointers" });
  const live = store.publicLoop(store.createLoop(makeLoop([finished], { status: "live" })));
  assert.equal(live.rounds[0].topic.title, "Trapping Rain Water");
  assert.equal("brief" in live.rounds[0], false);
  const done = store.publicLoop(makeLoop([{ ...finished, status: "done" }], { status: "done" }));
  assert.equal(done.rounds[0].brief, "use two pointers");
});

test("workspace snapshots keep at most 30 entries of at most 20 000 characters", () => {
  const big = "x".repeat(SNAPSHOT_CHARS_MAX + 5000);
  const snaps = Array.from({ length: 40 }, (_, i) => ({ t: i, content: i === 39 ? big : `v${i}` }));
  const round = makeRound(0, "dsa");
  round.workspace = { ...round.workspace, snapshots: snaps };
  const loop = store.createLoop(makeLoop([round]));
  const back = store.readLoop(loop.n)!;
  const s = back.rounds[0].workspace.snapshots;
  assert.equal(s.length, SNAPSHOTS_MAX);
  assert.equal(s[0].t, 10); // the oldest ten were dropped
  assert.equal(s[s.length - 1].content.length, SNAPSHOT_CHARS_MAX);
  assert.ok(s.every((x) => x.content.length <= SNAPSHOT_CHARS_MAX));
});

test("after a restart an unfinished loop is found and resumes where it was", () => {
  const live = makeRound(0, "dsa", { status: "live", elapsedSec: 600, turns: [{ k: 0, who: "interviewer", t0: 0, t1: 900, text: "Hello", source: "voice" }] });
  const a = store.createLoop(makeLoop([live, makeRound(1, "lld")], { status: "live", currentRound: 0 }));
  draft({ status: "done" });
  const again = createStore(dir);
  const resumable = again.listResumable();
  assert.deepEqual(resumable.map((l) => l.n), [a.n]);
  assert.equal(resumable[0].currentRound, 0);
  assert.equal(resumable[0].rounds[0].turns[0].text, "Hello");
  assert.equal(resumable[0].rounds[0].elapsedSec, 600);
});

test("settings and profile fall back to defaults and survive a rewrite", () => {
  assert.deepEqual(store.readSettings(), DEFAULT_SETTINGS);
  assert.deepEqual(store.readProfile(), EMPTY_PROFILE);
  store.writeSettings({ ...DEFAULT_SETTINGS, persona: "tough", speechRate: 1.2 });
  store.writeProfile({ ...EMPTY_PROFILE, role: "Backend engineer", projects: [{ name: "Orders", summary: "Order service", stack: ["Java"] }] });
  const again = createStore(dir);
  assert.equal(again.readSettings().persona, "tough");
  assert.equal(again.readSettings().endSilenceMs, DEFAULT_SETTINGS.endSilenceMs); // untouched fields keep their defaults
  assert.equal(again.readProfile().projects[0].name, "Orders");
});

test("delete removes the whole loop folder and says whether anything was there", () => {
  const a = draft();
  fs.mkdirSync(path.join(dir, String(a.n), "audio"));
  fs.writeFileSync(path.join(dir, String(a.n), "audio", "r0-t1.wav"), "x");
  assert.equal(store.deleteLoop(a.n), true);
  assert.equal(fs.existsSync(path.join(dir, String(a.n))), false);
  assert.equal(store.deleteLoop(a.n), false);
});

test("loop numbers from the URL are checked: only whole positive numbers", () => {
  assert.equal(store.readLoop(-1), null);
  assert.equal(store.readLoop(1.5), null);
  assert.equal(store.deleteLoop(Number.NaN), false);
  assert.equal(store.audioDir(3), path.join(dir, "3", "audio"));
  assert.throws(() => store.audioDir(-1));
});

test("a summary hides the title of a blind round until it has been taken, and carries the report numbers", () => {
  const blind = makeRound(0, "dsa", { topic: { kind: "problem", ref: "p-lc1", title: "1. Two Sum", hints: [] }, status: "pending" });
  const taken = makeRound(1, "dsa", { topic: { kind: "problem", ref: "p-lc2", title: "2. Add Two Numbers", hints: [] }, status: "done" });
  const design = makeRound(2, "hld", { topic: { kind: "resource", ref: "hld/x", title: "Design a feed", hints: [] }, status: "pending" });
  const s = summarize(makeLoop([blind, taken, design]));
  assert.deepEqual(s.rounds.map((r) => r.title), [HIDDEN_TITLE, "2. Add Two Numbers", "Design a feed"]);
  assert.deepEqual([s.overall, s.verdict, s.metrics], [null, null, { wpmMedian: null, fillerPer100: null, confidentShare: null }]);
  assert.ok(!JSON.stringify(s).includes("Two Sum"));
});
