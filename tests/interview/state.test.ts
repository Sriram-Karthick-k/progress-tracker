import { test } from "node:test";
import assert from "node:assert/strict";
import {
  abandonLoop,
  addElapsed,
  appendTurn,
  canLoopTransition,
  canRoundTransition,
  completeRound,
  endRound,
  finishLoop,
  newRound,
  setLoopStatus,
  skipRound,
  startRound,
} from "../../lib/interview/interviewState";
import { LOOP_STATUSES, ROUND_STATUSES, type Loop, type LoopStatus, type Word } from "../../lib/interview/interviewTypes";
import { makeLoop, makeRound, NOW, turn } from "./fixtures";

const LATER = "2026-12-14T10:30:00.000Z";
const word = (s: number, e: number): Word => ({ w: "x", s, e, p: 0.9 });

function liveLoop(): Loop {
  return makeLoop([makeRound(0, "dsa"), makeRound(1, "lld")], { status: "live", startedAt: NOW });
}
function liveWithRound(): Loop {
  const loop = liveLoop();
  const r = startRound(loop, 0, NOW);
  assert.equal(r.ok, true);
  return r.ok ? r.value : loop;
}

test("loop status: the allowed moves", () => {
  const ok: [LoopStatus, LoopStatus][] = [
    ["draft", "ready"], ["ready", "live"], ["live", "paused"], ["paused", "live"], ["live", "analyzing"], ["analyzing", "done"],
  ];
  for (const [a, b] of ok) assert.equal(canLoopTransition(a, b), true, `${a} -> ${b}`);
});

test("loop status: refused moves", () => {
  const refused: [LoopStatus, LoopStatus][] = [
    ["draft", "live"], // the lobby (ready) cannot be skipped
    ["ready", "done"], ["live", "done"], ["paused", "analyzing"], ["done", "live"], ["done", "analyzing"], ["analyzing", "live"],
  ];
  for (const [a, b] of refused) assert.equal(canLoopTransition(a, b), false, `${a} -> ${b}`);
});

test("loop status: abandon is possible from every state before done, never after", () => {
  for (const s of LOOP_STATUSES) {
    const expected = s !== "done" && s !== "abandoned";
    assert.equal(canLoopTransition(s, "abandoned"), expected, s);
  }
  for (const s of LOOP_STATUSES) assert.equal(canLoopTransition("abandoned", s), false);
});

test("round status: pending, live, break, done; a started round never returns to pending", () => {
  assert.equal(canRoundTransition("pending", "live"), true);
  assert.equal(canRoundTransition("live", "break"), true);
  assert.equal(canRoundTransition("break", "done"), true);
  assert.equal(canRoundTransition("pending", "skipped"), true);
  assert.equal(canRoundTransition("live", "pending"), false);
  assert.equal(canRoundTransition("break", "pending"), false);
  assert.equal(canRoundTransition("done", "pending"), false);
  assert.equal(canRoundTransition("skipped", "live"), false);
  assert.equal(canRoundTransition("break", "live"), false);
  for (const s of ROUND_STATUSES) assert.equal(canRoundTransition(s, s), false);
});

test("setLoopStatus stamps startedAt once and finishedAt when done", () => {
  const ready = makeLoop([makeRound(0)], { status: "ready" });
  const live = setLoopStatus(ready, "live", NOW);
  assert.equal(live.ok && live.value.startedAt, NOW);
  const paused = live.ok ? setLoopStatus(live.value, "paused", LATER) : live;
  const resumed = paused.ok ? setLoopStatus(paused.value, "live", LATER) : paused;
  assert.equal(resumed.ok && resumed.value.startedAt, NOW); // resume does not restart it
  const analyzing = makeLoop([makeRound(0)], { status: "analyzing" });
  const done = setLoopStatus(analyzing, "done", LATER);
  assert.equal(done.ok && done.value.finishedAt, LATER);
});

test("setLoopStatus refuses with a plain sentence", () => {
  const r = setLoopStatus(makeLoop([makeRound(0)]), "live", NOW);
  assert.equal(r.ok, false);
  if (!r.ok) assert.match(r.refusal, /draft/);
});

test("abandonLoop keeps all the data", () => {
  const loop = liveWithRound();
  const r = abandonLoop(loop, LATER);
  assert.equal(r.ok, true);
  if (r.ok) {
    assert.equal(r.value.status, "abandoned");
    assert.equal(r.value.rounds[0].brief, "hidden notes 0");
  }
  const done = makeLoop([makeRound(0)], { status: "done" });
  assert.equal(abandonLoop(done, LATER).ok, false);
});

test("startRound: needs a live loop and a pending round, and sets the current round", () => {
  const r = startRound(liveLoop(), 1, NOW);
  assert.equal(r.ok, true);
  if (r.ok) {
    assert.equal(r.value.rounds[1].status, "live");
    assert.equal(r.value.rounds[1].startedAt, NOW);
    assert.equal(r.value.currentRound, 1);
  }
  assert.equal(startRound(makeLoop([makeRound(0)], { status: "paused" }), 0, NOW).ok, false);
  assert.equal(startRound(makeLoop([makeRound(0)], { status: "ready" }), 0, NOW).ok, false);
  assert.equal(startRound(liveLoop(), 7, NOW).ok, false);
});

test("startRound: at most one live round per loop", () => {
  const loop = liveWithRound();
  const second = startRound(loop, 1, NOW);
  assert.equal(second.ok, false);
  if (!second.ok) assert.match(second.refusal, /already/i);
});

test("a round on its break screen does not block the next round", () => {
  const ended = endRound(liveWithRound(), 0, LATER);
  assert.equal(ended.ok, true);
  if (ended.ok) {
    assert.equal(ended.value.rounds[0].status, "break");
    assert.equal(ended.value.status, "live"); // another round is still pending
    assert.equal(startRound(ended.value, 1, LATER).ok, true);
  }
});

test("endRound of the last round moves the loop to analyzing; skipped rounds do not count as pending", () => {
  const loop = makeLoop([makeRound(0), makeRound(1, "hld", { status: "skipped" })], { status: "live", startedAt: NOW });
  const started = startRound(loop, 0, NOW);
  assert.equal(started.ok, true);
  if (!started.ok) return;
  const ended = endRound(started.value, 0, LATER);
  assert.equal(ended.ok, true);
  if (ended.ok) {
    assert.equal(ended.value.status, "analyzing");
    assert.equal(ended.value.rounds[0].endedAt, LATER);
  }
});

test("endRound refuses a round that is not live", () => {
  assert.equal(endRound(liveLoop(), 0, LATER).ok, false);
});

test("completeRound: break to done only", () => {
  const ended = endRound(liveWithRound(), 0, LATER);
  assert.equal(ended.ok, true);
  if (!ended.ok) return;
  const done = completeRound(ended.value, 0);
  assert.equal(done.ok && done.value.rounds[0].status, "done");
  assert.equal(completeRound(liveLoop(), 0).ok, false);
});

test("skipRound: pending only", () => {
  const r = skipRound(liveLoop(), 1);
  assert.equal(r.ok && r.value.rounds[1].status, "skipped");
  assert.equal(skipRound(liveWithRound(), 0).ok, false);
});

test("finishLoop: analyzing to done and stamps finishedAt", () => {
  const loop = makeLoop([makeRound(0, "dsa", { status: "done" })], { status: "analyzing" });
  const r = finishLoop(loop, LATER);
  assert.equal(r.ok && r.value.status, "done");
  assert.equal(r.ok && r.value.finishedAt, LATER);
  assert.equal(finishLoop(liveLoop(), LATER).ok, false);
});

test("appendTurn: k strictly increasing", () => {
  let loop = liveWithRound();
  const first = appendTurn(loop.rounds[0], turn(0, "interviewer", 0, 1000));
  assert.equal(first.ok, true);
  if (!first.ok) return;
  loop = { ...loop, rounds: [first.value, loop.rounds[1]] };
  const dup = appendTurn(first.value, turn(0, "me", 1000, 2000));
  assert.equal(dup.ok, false);
  const back = appendTurn(first.value, turn(0, "me", 1000, 2000));
  assert.equal(back.ok, false);
  const next = appendTurn(first.value, turn(1, "me", 1000, 2000));
  assert.equal(next.ok, true);
  const gap = appendTurn(first.value, turn(5, "me", 1000, 2000));
  assert.equal(gap.ok, true); // strictly increasing, gaps are allowed
  assert.equal(first.value.turns.length, 1); // the input is never mutated
});

test("appendTurn: the first turn may start at any k >= 0 but not negative", () => {
  const r = liveWithRound().rounds[0];
  assert.equal(appendTurn(r, turn(-1, "interviewer", 0, 10)).ok, false);
  assert.equal(appendTurn(r, turn(0, "interviewer", 0, 10)).ok, true);
});

test("appendTurn: t1 >= t0, and times are monotonic except for a barge-in", () => {
  const r0 = liveWithRound().rounds[0];
  assert.equal(appendTurn(r0, turn(0, "interviewer", 500, 100)).ok, false); // t1 < t0
  const a = appendTurn(r0, turn(0, "interviewer", 0, 5000));
  assert.equal(a.ok, true);
  if (!a.ok) return;
  assert.equal(appendTurn(a.value, turn(1, "me", 4000, 6000)).ok, false); // overlaps without barge-in
  assert.equal(appendTurn(a.value, turn(1, "me", 4000, 6000, "x", { bargeIn: true })).ok, true);
  assert.equal(appendTurn(a.value, turn(1, "me", -1, 6000, "x", { bargeIn: true })).ok, false); // before the previous turn started
  assert.equal(appendTurn(a.value, turn(1, "me", 5000, 6000)).ok, true); // touching is fine
});

test("appendTurn: words only for my voice turns, in order", () => {
  const r0 = liveWithRound().rounds[0];
  assert.equal(appendTurn(r0, turn(0, "me", 0, 100, "a b", { words: [word(0, 50), word(50, 100)] })).ok, true);
  assert.equal(appendTurn(r0, turn(0, "interviewer", 0, 100, "a b", { words: [word(0, 50)] })).ok, false);
  assert.equal(appendTurn(r0, turn(0, "me", 0, 100, "a b", { source: "typed", words: [word(0, 50)] })).ok, false);
  assert.equal(appendTurn(r0, turn(0, "me", 0, 100, "a b", { words: [word(50, 100), word(0, 50)] })).ok, false);
});

test("appendTurn: audio only for my voice turns", () => {
  const r0 = liveWithRound().rounds[0];
  assert.equal(appendTurn(r0, turn(0, "me", 0, 100, "a", { audio: "r0-t0.wav" })).ok, true);
  assert.equal(appendTurn(r0, turn(0, "me", 0, 100, "a", { source: "typed", audio: "r0-t0.wav" })).ok, false);
  assert.equal(appendTurn(r0, turn(0, "interviewer", 0, 100, "a", { audio: "r0-t0.wav" })).ok, false);
});

test("appendTurn: only a live round takes turns", () => {
  assert.equal(appendTurn(makeRound(0), turn(0, "me", 0, 10)).ok, false);
  assert.equal(appendTurn(makeRound(0, "dsa", { status: "break" }), turn(0, "me", 0, 10)).ok, false);
});

test("addElapsed: counts only while the loop and the round are live", () => {
  const live = liveWithRound();
  const r = addElapsed(live, 0, 30);
  assert.equal(r.ok && r.value.rounds[0].elapsedSec, 30);
  const paused = { ...live, status: "paused" as const };
  assert.equal(addElapsed(paused, 0, 30).ok, false);
  assert.equal(addElapsed(liveLoop(), 0, 30).ok, false); // round still pending
  assert.equal(addElapsed(live, 0, -5).ok, false);
});

test("addElapsed rounds to whole seconds", () => {
  const r = addElapsed(liveWithRound(), 0, 1.6);
  assert.equal(r.ok && r.value.rounds[0].elapsedSec, 2);
});

test("a new round is pending, empty and shaped for its type", () => {
  const topic = { kind: "problem" as const, ref: "p-lc1", title: "1. Two Sum", hints: ["h"] };
  const dsa = newRound({ i: 0, type: "dsa", topic, brief: "notes", timeBoxMin: 45 });
  assert.equal(dsa.status, "pending");
  assert.deepEqual(dsa.workspace, { kind: "code", language: "java", content: "", snapshots: [] });
  assert.deepEqual([dsa.turns, dsa.elapsedSec, dsa.hintsUsed, dsa.score, dsa.metrics, dsa.startedAt], [[], 0, 0, null, null, null]);
  assert.equal(dsa.brief, "notes");
  assert.equal(newRound({ i: 1, type: "final", topic, brief: "", timeBoxMin: 30 }).workspace.kind, "none");
  assert.equal(newRound({ i: 2, type: "hld", topic, brief: "", timeBoxMin: 45 }).workspace.language, null);
});

test("after a round ends or is skipped, the loop points at the next round still to play", () => {
  const loop = makeLoop([makeRound(0, "dsa"), makeRound(1, "lld"), makeRound(2, "hld")], { status: "live", startedAt: NOW });
  const started = startRound(loop, 0, NOW);
  assert.ok(started.ok);
  if (!started.ok) return;
  const ended = endRound(started.value, 0, LATER);
  assert.ok(ended.ok);
  if (!ended.ok) return;
  assert.equal(ended.value.currentRound, 1, "the next round is up, but it does not start by itself");
  assert.equal(ended.value.rounds[1].status, "pending");
  const skipped = skipRound(ended.value, 1, LATER);
  assert.ok(skipped.ok);
  if (!skipped.ok) return;
  assert.equal(skipped.value.currentRound, 2);
  const last = startRound(skipped.value, 2, LATER);
  assert.ok(last.ok);
  if (!last.ok) return;
  const done = endRound(last.value, 2, LATER);
  assert.ok(done.ok);
  if (done.ok) {
    assert.equal(done.value.currentRound, 2, "nothing is left to play: it stays on the last round");
    assert.equal(done.value.status, "analyzing");
  }
});

test("skipping the only round that is left moves the loop on to analyzing", () => {
  const loop = makeLoop([makeRound(0, "dsa", { status: "break" }), makeRound(1, "lld")], { status: "live", startedAt: NOW });
  const r = skipRound(loop, 1, LATER);
  assert.ok(r.ok);
  if (r.ok) assert.equal(r.value.status, "analyzing");
});
