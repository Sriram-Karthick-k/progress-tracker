import { test } from "node:test";
import assert from "node:assert/strict";
import { applyPatch, parseConfirm, parsePatch, parseTurnRequest, recordInterviewerTurn, recordMyTurn, undoMyTurn, type TurnRequest } from "../../lib/interview/interviewApi";
import { SNAPSHOTS_MAX, type Loop } from "../../lib/interview/interviewTypes";
import { makeLoop, makeRound, NOW, turn } from "./fixtures";

const T0 = Date.parse(NOW);
const at = (sec: number) => new Date(T0 + sec * 1000).toISOString();
const must = <T>(r: { ok: true; value: T } | { ok: false; refusal: string }): T => {
  assert.ok(r.ok, r.ok ? "" : r.refusal);
  return (r as { ok: true; value: T }).value;
};
const refused = (r: { ok: boolean; refusal?: string }) => (r.ok ? assert.fail("expected a refusal") : (r as { refusal: string }).refusal);

/** A live loop with one live DSA round that started at NOW. */
const live = (over: Partial<Loop> = {}): Loop =>
  makeLoop([makeRound(0, "dsa", { status: "live", startedAt: NOW })], { status: "live", startedAt: NOW, ...over });
const parsedTurn = (body: unknown): TurnRequest => {
  const p = parseTurnRequest(body);
  assert.ok(p.ok, p.ok ? "" : p.error);
  return (p as { ok: true; value: TurnRequest }).value;
};
const me = (over: Record<string, unknown> = {}) => ({ text: "I would use a hash map", source: "voice", t0: 61_000, t1: 70_000, bargeIn: false, ...over });

// ---------- parsePatch ----------

test("parsePatch accepts every state action and rejects anything else", () => {
  for (const action of ["ready", "start", "pause", "resume", "abandon"]) assert.deepEqual(parsePatch({ action }), { ok: true, value: { action } });
  assert.deepEqual(parsePatch({ action: "pause", elapsedSec: 12.4 }), { ok: true, value: { action: "pause", elapsedSec: 12.4 } });
  assert.deepEqual(parsePatch({ action: "round.start", round: 0 }), { ok: true, value: { action: "round.start", round: 0 } });
  assert.deepEqual(parsePatch({ action: "round.end", round: 1, reason: "timeout", elapsedSec: 2700 }), { ok: true, value: { action: "round.end", round: 1, reason: "timeout", elapsedSec: 2700 } });
  for (const bad of [null, "start", {}, { action: "explode" }, { action: "round.start" }, { action: "round.start", round: -1 }, { action: "round.start", round: 1.5 }, { action: "round.end", round: 0, reason: "whenever" }, { action: "pause", elapsedSec: -1 }, { action: "pause", elapsedSec: "soon" }]) {
    assert.equal(parsePatch(bad).ok, false, JSON.stringify(bad));
  }
});

test("parsePatch checks a workspace save: language, size, round", () => {
  assert.deepEqual(parsePatch({ action: "workspace", round: 0, content: "int a;", language: "java" }), { ok: true, value: { action: "workspace", round: 0, content: "int a;", language: "java" } });
  assert.equal(parsePatch({ action: "workspace", round: 0, content: "x", language: "cobol" }).ok, false);
  assert.equal(parsePatch({ action: "workspace", round: 0, content: 5, language: "java" }).ok, false);
  const big = parsePatch({ action: "workspace", round: 0, content: "x".repeat(500_001), language: "java" });
  assert.equal(parsePatch({ action: "workspace", round: 0, content: "x".repeat(200_000), language: null, text: "notes" }).ok, true); // a busy whiteboard scene still fits
  assert.equal(big.ok, false);
  assert.equal((big as { status?: number }).status, 422);
});

// ---------- applyPatch ----------

test("a loop goes draft, ready, live, paused, live and abandoned through the actions, and refuses the wrong order", () => {
  let loop = makeLoop([makeRound(0)], { status: "draft" });
  assert.ok(refused(applyPatch(loop, { action: "start" }, at(0))).length > 0);
  loop = must(applyPatch(loop, { action: "ready" }, at(0)));
  loop = must(applyPatch(loop, { action: "start" }, at(1)));
  assert.equal(loop.status, "live");
  assert.equal(loop.startedAt, at(1));
  loop = must(applyPatch(loop, { action: "pause" }, at(2)));
  assert.equal(loop.status, "paused");
  loop = must(applyPatch(loop, { action: "resume" }, at(3)));
  assert.equal(loop.status, "live");
  loop = must(applyPatch(loop, { action: "abandon" }, at(4)));
  assert.equal(loop.status, "abandoned");
  assert.ok(refused(applyPatch(loop, { action: "resume" }, at(5))).length > 0);
});

test("a round starts once, ends into a break, and the clock is what the page reports but never more than the wall clock allows", () => {
  let loop = makeLoop([makeRound(0), makeRound(1)], { status: "live", startedAt: NOW });
  loop = must(applyPatch(loop, { action: "round.start", round: 0 }, at(0)));
  assert.equal(loop.rounds[0].status, "live");
  assert.equal(loop.rounds[0].startedAt, at(0));
  assert.ok(refused(applyPatch(loop, { action: "round.start", round: 1 }, at(1))).includes("live")); // one round at a time
  // the page says 600 s after 650 s of wall clock: fine; a page claiming 5000 s after 650 s is capped
  const paused = must(applyPatch(loop, { action: "pause", elapsedSec: 600 }, at(650)));
  assert.equal(paused.rounds[0].elapsedSec, 600);
  const capped = must(applyPatch(loop, { action: "pause", elapsedSec: 5000 }, at(650)));
  assert.ok(capped.rounds[0].elapsedSec <= 655);
  // the clock never goes backwards
  const back = must(applyPatch(paused, { action: "resume" }, at(660)));
  assert.equal(must(applyPatch(back, { action: "pause", elapsedSec: 10 }, at(700))).rounds[0].elapsedSec, 600);
  const ended = must(applyPatch(back, { action: "round.end", round: 0, reason: "manual", elapsedSec: 700 }, at(720)));
  assert.equal(ended.rounds[0].status, "break");
  assert.equal(ended.rounds[0].elapsedSec, 700);
  assert.equal(ended.rounds[0].endedAt, at(720));
  assert.equal(ended.status, "live"); // round 1 is still pending
  assert.ok(refused(applyPatch(ended, { action: "round.end", round: 0, reason: "manual" }, at(730))).length > 0);
});

test("saving the workspace keeps the latest content and a snapshot at most every 30 seconds, never more than the cap", () => {
  let loop = live();
  const save = (content: string, sec: number, language: string | null = "java") =>
    (loop = must(applyPatch(loop, { action: "workspace", round: 0, content, language, elapsedSec: sec }, at(sec))));
  save("class A {", 5);
  assert.equal(loop.rounds[0].workspace.content, "class A {");
  assert.equal(loop.rounds[0].workspace.snapshots.length, 1); // the first save is a snapshot
  save("class A { int x;", 20);
  assert.equal(loop.rounds[0].workspace.snapshots.length, 1); // too soon
  save("class A { int x; }", 40);
  assert.equal(loop.rounds[0].workspace.snapshots.length, 2);
  assert.deepEqual(loop.rounds[0].workspace.snapshots[1], { t: 40_000, content: "class A { int x; }" });
  save("class A { int x; }", 100); // same content again: nothing new
  assert.equal(loop.rounds[0].workspace.snapshots.length, 2);
  save("print(1)", 140, "python");
  assert.equal(loop.rounds[0].workspace.language, "python");
  for (let s = 200; s < 200 + 40 * (SNAPSHOTS_MAX + 5); s += 40) save(`v${s}`, s);
  assert.ok(loop.rounds[0].workspace.snapshots.length <= SNAPSHOTS_MAX);
});

test("the workspace can only be saved while the round is live and for a round that exists", () => {
  const pending = makeLoop([makeRound(0)], { status: "live" });
  assert.ok(refused(applyPatch(pending, { action: "workspace", round: 0, content: "x", language: "java" }, at(0))).length > 0);
  assert.ok(refused(applyPatch(live(), { action: "workspace", round: 3, content: "x", language: "java" }, at(0))).length > 0);
  assert.ok(refused(applyPatch(live({ status: "paused" }), { action: "workspace", round: 0, content: "x", language: "java" }, at(0))).length > 0);
});

// ---------- parseTurnRequest ----------

test("parseTurnRequest accepts a spoken turn, a typed turn, and a button on its own", () => {
  const spoken = parsedTurn({ round: 0, me: me({ words: [{ w: "so", s: 61_100, e: 61_300, p: 0.9 }], audio: "r0-t3.wav" }), event: null, workspaceChanged: true, elapsedSec: 71 });
  assert.equal(spoken.me?.text, "I would use a hash map");
  assert.equal(spoken.me?.words?.length, 1);
  assert.equal(spoken.me?.audio, "r0-t3.wav");
  assert.equal(spoken.workspaceChanged, true);
  assert.equal(spoken.elapsedSec, 71);
  const typed = parsedTurn({ round: 0, me: me({ source: "typed", words: [{ w: "x", s: 0, e: 1, p: 1 }], audio: "r0-t3.wav" }) });
  assert.equal(typed.me?.words, undefined); // typed turns have no timings and no audio
  assert.equal(typed.me?.audio, undefined);
  const button = parsedTurn({ round: 0, me: null, event: "hint" });
  assert.deepEqual([button.me, button.event, button.workspaceChanged], [null, "hint", false]);
});

test("parseTurnRequest rejects what makes no sense", () => {
  for (const bad of [
    null,
    {},
    { round: "0", me: null, event: "hint" },
    { round: 0, me: null, event: null }, // nothing to send
    { round: 0, me: null, event: "dance" },
    { round: 0, me: me({ text: "" }) },
    { round: 0, me: me({ text: "   " }) },
    { round: 0, me: me({ text: "x".repeat(4001) }) },
    { round: 0, me: me({ source: "telepathy" }) },
    { round: 0, me: me({ t0: 10, t1: 5 }) },
    { round: 0, me: me({ t0: -1 }) },
    { round: 0, me: me({ audio: "../../secret.wav" }) },
    { round: 0, me: me({ words: "no" }) },
    { round: 0, me: "hello", event: null },
    { round: 0, me: null, event: "hint", elapsedSec: -3 },
  ]) {
    assert.equal(parseTurnRequest(bad).ok, false, JSON.stringify(bad));
  }
});

// ---------- recordMyTurn ----------

test("my turn is appended with its signals, numbered after the last, and the next interviewer turn is announced", () => {
  let loop = live();
  loop = { ...loop, rounds: [{ ...loop.rounds[0], turns: [turn(0, "interviewer", 1_000, 9_000, "Here is the problem.")] }] };
  const r = must(recordMyTurn(loop, parsedTurn({ round: 0, me: me({ text: "Um, I think maybe a hash map" }) }), at(80)));
  const t = r.loop.rounds[0].turns;
  assert.equal(t.length, 2);
  assert.deepEqual([t[1].k, t[1].who, t[1].source], [1, "me", "voice"]);
  assert.ok(t[1].signals && t[1].signals.wordCount === 7 && t[1].signals.fillers >= 1);
  assert.equal(r.nextK, 2);
  assert.equal(r.heard, null);
});

test("an event with no speech adds no turn; a hint counts, the others do not", () => {
  const hint = must(recordMyTurn(live(), parsedTurn({ round: 0, me: null, event: "hint" }), at(10)));
  assert.equal(hint.loop.rounds[0].turns.length, 0);
  assert.equal(hint.loop.rounds[0].hintsUsed, 1);
  assert.equal(hint.nextK, 0);
  for (const event of ["start", "repeat", "think", "nudge", "end-time"]) {
    assert.equal(must(recordMyTurn(live(), parsedTurn({ round: 0, me: null, event }), at(10))).loop.rounds[0].hintsUsed, 0, event);
  }
});

test("after a barge-in the interviewer is told what was actually heard, from the saved turn", () => {
  const base = live();
  const loop: Loop = { ...base, rounds: [{ ...base.rounds[0], turns: [turn(0, "interviewer", 1_000, 9_000, "How would you find two numbers")] }] };
  const r = must(recordMyTurn(loop, parsedTurn({ round: 0, me: me({ t0: 8_800, t1: 14_000, bargeIn: true, text: "wait, can it be empty" }) }), at(30)));
  assert.equal(r.heard, "How would you find two numbers");
  assert.equal(r.loop.rounds[0].turns[1].bargeIn, true);
});

test("small timing noise never loses a turn", () => {
  const base = live();
  const loop: Loop = { ...base, rounds: [{ ...base.rounds[0], turns: [turn(0, "interviewer", 1_000, 9_000, "Go ahead.")] }] };
  // my audio starts 250 ms before the interviewer's last word ended
  const r = must(recordMyTurn(loop, parsedTurn({ round: 0, me: me({ t0: 8_750, t1: 12_000 }) }), at(20)));
  assert.equal(r.loop.rounds[0].turns[1].t0, 9_000);
});

test("a turn is refused when the round or the loop is not live, or the round does not exist", () => {
  assert.ok(refused(recordMyTurn(live({ status: "paused" }), parsedTurn({ round: 0, me: me() }), at(1))).length > 0);
  assert.ok(refused(recordMyTurn(makeLoop([makeRound(0)], { status: "live" }), parsedTurn({ round: 0, me: me() }), at(1))).length > 0);
  assert.ok(refused(recordMyTurn(live(), parsedTurn({ round: 4, me: me() }), at(1))).length > 0);
});

test("the clock the page reports is recorded with the turn", () => {
  const r = must(recordMyTurn(live(), parsedTurn({ round: 0, me: me(), elapsedSec: 90 }), at(100)));
  assert.equal(r.loop.rounds[0].elapsedSec, 90);
});

// ---------- the interviewer's turn ----------

const confirmBody = (over: Record<string, unknown> = {}) => ({ round: 0, turn: 1, spoken: "Why a hash map?", t0: 20_000, t1: 23_000, bargeIn: false, ...over });
const withMine = () => {
  const base = live();
  return { ...base, rounds: [{ ...base.rounds[0], turns: [turn(0, "me", 1_000, 9_000, "hello")] }] } as Loop;
};

test("parseConfirm needs a round, a turn number and the words that were heard", () => {
  assert.equal(parseConfirm(confirmBody()).ok, true);
  for (const bad of [null, {}, confirmBody({ turn: -1 }), confirmBody({ turn: 1.5 }), confirmBody({ spoken: "" }), confirmBody({ spoken: "x".repeat(4001) }), confirmBody({ t0: 5, t1: 1 }), confirmBody({ round: "0" })]) {
    assert.equal(parseConfirm(bad).ok, false, JSON.stringify(bad));
  }
});

test("the interviewer's turn is written with the text actually heard, as the next turn of the round", () => {
  const c = parseConfirm(confirmBody());
  assert.ok(c.ok);
  const r = must(recordInterviewerTurn(withMine(), (c as { ok: true; value: Parameters<typeof recordInterviewerTurn>[1] }).value));
  assert.equal(r.duplicate, false);
  const t = r.loop.rounds[0].turns;
  assert.deepEqual([t.length, t[1].k, t[1].who, t[1].text, t[1].source], [2, 1, "interviewer", "Why a hash map?", "voice"]);
  assert.equal(t[1].signals, undefined); // signals are for my turns only
});

test("confirming the same reply twice changes nothing", () => {
  const c = (parseConfirm(confirmBody()) as { ok: true; value: Parameters<typeof recordInterviewerTurn>[1] }).value;
  const once = must(recordInterviewerTurn(withMine(), c));
  const twice = must(recordInterviewerTurn(once.loop, c));
  assert.equal(twice.duplicate, true);
  assert.equal(twice.loop.rounds[0].turns.length, 2);
});

test("a reply that no longer fits the conversation is refused, not forced in", () => {
  const value = (over: Record<string, unknown>) => (parseConfirm(confirmBody(over)) as { ok: true; value: Parameters<typeof recordInterviewerTurn>[1] }).value;
  assert.ok(refused(recordInterviewerTurn(withMine(), value({ turn: 5 }))).length > 0); // a gap
  assert.ok(refused(recordInterviewerTurn(withMine(), value({ turn: 0 }))).length > 0); // that place is my turn
  assert.ok(refused(recordInterviewerTurn(live({ status: "paused" }), value({ turn: 0 }))).length > 0);
  assert.ok(refused(recordInterviewerTurn(withMine(), value({ round: 3 }))).length > 0);
});

test("an interviewer turn that starts a hair before my turn ended is nudged into place", () => {
  const c = (parseConfirm(confirmBody({ t0: 8_900, t1: 12_000 })) as { ok: true; value: Parameters<typeof recordInterviewerTurn>[1] }).value;
  const r = must(recordInterviewerTurn(withMine(), c));
  assert.equal(r.loop.rounds[0].turns[1].t0, 9_000);
});

test("when the interviewer cannot answer, my turn and the hint are taken back so a retry does not double them", () => {
  const base = live();
  const loop: Loop = { ...base, rounds: [{ ...base.rounds[0], turns: [turn(0, "interviewer", 1_000, 9_000, "Go on.")] }] };
  const req = parsedTurn({ round: 0, me: me(), event: "hint" });
  const done = must(recordMyTurn(loop, req, at(30)));
  assert.equal(done.loop.rounds[0].turns.length, 2);
  assert.equal(done.loop.rounds[0].hintsUsed, 1);
  const undone = undoMyTurn(done.loop, req, done.nextK);
  assert.deepEqual(undone.rounds[0].turns, loop.rounds[0].turns);
  assert.equal(undone.rounds[0].hintsUsed, 0);
  // sending it again lands exactly where it did the first time
  assert.deepEqual(must(recordMyTurn(undone, req, at(40))).loop.rounds[0].turns.map((t) => t.k), [0, 1]);
  // something came after my turn: leave the conversation alone
  const later = { ...done.loop, rounds: [{ ...done.loop.rounds[0], turns: [...done.loop.rounds[0].turns, turn(2, "interviewer", 80_000, 82_000, "Okay.")] }] };
  assert.equal(undoMyTurn(later, req, done.nextK).rounds[0].turns.length, 3);
  // a button with no speech only gives the hint back
  const button = parsedTurn({ round: 0, me: null, event: "hint" });
  const pressed = must(recordMyTurn(loop, button, at(30)));
  assert.equal(undoMyTurn(pressed.loop, button, pressed.nextK).rounds[0].hintsUsed, 0);
});

// ---------- override and reanalyze ----------

const sample = (k: number, label: "confident" | "uncertain", over: Partial<import("../../lib/interview/interviewTypes").AffectSample> = {}) => ({
  k, label, valence: 0, arousal: 0.4, certainty: 0.5, evidence: ["x"], context: "", override: null, ...over,
});
const doneLoop = (): Loop => {
  const round = makeRound(0, "dsa", { status: "done", analysis: "done", turns: [turn(0, "me", 0, 1000, "x")], affect: [sample(1, "uncertain"), sample(3, "confident")] });
  return makeLoop([round], {
    status: "done",
    report: {
      overall: 60, verdict: "lean-hire", weights: { dsa: 100 }, summary: "s",
      delivery: { wpmMedian: 130, fillerPer100: 1, hedgePer100: 1, longPauseCount: 0, medianResponseLatencyMs: 900, talkRatio: 0.5, notes: [] },
      emotion: {
        distribution: { uncertain: 1, confident: 1 },
        timeline: [{ round: 0, k: 1, label: "uncertain", valence: 0, arousal: 0.4 }, { round: 0, k: 3, label: "confident", valence: 0, arousal: 0.4 }],
        moments: [{ round: 0, k: 1, label: "uncertain", quote: "x", context: "", tip: "t" }],
        notes: [],
      },
      actions: ["a", "b", "c"], generatedAt: NOW, model: "sonnet",
    },
  });
};

test("parsePatch reads an emotion correction and a re-analysis request", () => {
  assert.deepEqual(parsePatch({ action: "override", round: 0, k: 1, label: "steady" }), { ok: true, value: { action: "override", round: 0, k: 1, label: "steady" } });
  assert.deepEqual(parsePatch({ action: "override", round: 0, k: 1, label: null }), { ok: true, value: { action: "override", round: 0, k: 1, label: null } });
  assert.deepEqual(parsePatch({ action: "reanalyze", round: null }), { ok: true, value: { action: "reanalyze", round: null } });
  assert.deepEqual(parsePatch({ action: "reanalyze", round: 2 }), { ok: true, value: { action: "reanalyze", round: 2 } });
  for (const bad of [{ action: "override", round: 0, k: 1, label: "angry" }, { action: "override", round: 0, label: "steady" }, { action: "override", round: -1, k: 1, label: null }, { action: "reanalyze" }, { action: "reanalyze", round: "x" }]) {
    assert.equal(parsePatch(bad).ok, false, JSON.stringify(bad));
  }
});

test("a correction changes the label I see and the report's emotion numbers, and clearing it puts the estimate back", () => {
  const corrected = must(applyPatch(doneLoop(), { action: "override", round: 0, k: 1, label: "steady" }, at(0)));
  assert.equal(corrected.rounds[0].affect[0].override, "steady");
  assert.equal(corrected.rounds[0].affect[0].label, "uncertain", "the estimate itself is kept");
  assert.deepEqual(corrected.report?.emotion.distribution, { steady: 1, confident: 1 });
  assert.equal(corrected.report?.emotion.timeline[0].label, "steady");
  assert.equal(corrected.report?.emotion.moments[0].label, "steady");
  const cleared = must(applyPatch(corrected, { action: "override", round: 0, k: 1, label: null }, at(1)));
  assert.equal(cleared.rounds[0].affect[0].override, null);
  assert.deepEqual(cleared.report?.emotion.distribution, { uncertain: 1, confident: 1 });
  assert.equal(cleared.report?.emotion.moments[0].label, "uncertain");
  const same = must(applyPatch(doneLoop(), { action: "override", round: 0, k: 1, label: "uncertain" }, at(0)));
  assert.equal(same.rounds[0].affect[0].override, null, "choosing the estimate again is no correction");
});

test("a correction needs a finished loop and a turn that has an estimate", () => {
  assert.ok(refused(applyPatch({ ...doneLoop(), status: "analyzing" }, { action: "override", round: 0, k: 1, label: "steady" }, at(0))).length > 0);
  assert.ok(refused(applyPatch(doneLoop(), { action: "override", round: 0, k: 2, label: "steady" }, at(0))).includes("estimate"));
  assert.ok(refused(applyPatch(doneLoop(), { action: "override", round: 4, k: 1, label: "steady" }, at(0))).length > 0);
});

test("a re-analysis is allowed once the rounds are played, for a round that exists, and changes nothing by itself", () => {
  const loop = doneLoop();
  assert.deepEqual(must(applyPatch(loop, { action: "reanalyze", round: null }, at(0))), loop);
  assert.deepEqual(must(applyPatch(loop, { action: "reanalyze", round: 0 }, at(0))), loop);
  assert.ok(refused(applyPatch(loop, { action: "reanalyze", round: 3 }, at(0))).length > 0);
  assert.ok(refused(applyPatch(live(), { action: "reanalyze", round: null }, at(0))).length > 0);
  assert.ok(refused(applyPatch(makeLoop([makeRound(0, "dsa", { status: "pending" })], { status: "analyzing" }), { action: "reanalyze", round: 0 }, at(0))).includes("not been played"));
});

// ---------- skipping a round, and the whiteboard's notes ----------

test("parsePatch reads a skipped round", () => {
  assert.deepEqual(parsePatch({ action: "round.skip", round: 2 }), { ok: true, value: { action: "round.skip", round: 2 } });
  assert.equal(parsePatch({ action: "round.skip" }).ok, false);
  assert.equal(parsePatch({ action: "round.skip", round: -1 }).ok, false);
});

test("a round that has not started can be skipped; one that is live or over cannot", () => {
  const loop = makeLoop([makeRound(0, "dsa", { status: "live", startedAt: NOW }), makeRound(1, "lld"), makeRound(2, "hld")], { status: "live", startedAt: NOW });
  const skipped = must(applyPatch(loop, { action: "round.skip", round: 1 }, at(0)));
  assert.equal(skipped.rounds[1].status, "skipped");
  assert.equal(skipped.status, "live", "round 3 is still to play");
  assert.ok(refused(applyPatch(loop, { action: "round.skip", round: 0 }, at(0))).length > 0, "a live round is ended, not skipped");
  assert.ok(refused(applyPatch(loop, { action: "round.skip", round: 9 }, at(0))).length > 0);
  assert.ok(refused(applyPatch({ ...loop, status: "paused" }, { action: "round.skip", round: 1 }, at(0))).length > 0, "a paused loop is resumed first");
});

test("parsePatch accepts the whiteboard's notes with a workspace save, and only as text", () => {
  const ok = parsePatch({ action: "workspace", round: 0, content: "{}", language: null, text: "assume 10k writes a second" });
  assert.deepEqual(ok, { ok: true, value: { action: "workspace", round: 0, content: "{}", language: null, text: "assume 10k writes a second" } });
  assert.equal(parsePatch({ action: "workspace", round: 0, content: "{}", language: null, text: 5 }).ok, false);
  const big = parsePatch({ action: "workspace", round: 0, content: "{}", language: null, text: "x".repeat(20_001) });
  assert.equal(big.ok, false);
});

test("a whiteboard save keeps the scene and the notes, and its history holds the words, not the JSON", () => {
  const scene = JSON.stringify({ elements: [{ id: "a", type: "rectangle" }, { id: "t", type: "text", text: "Cache", containerId: "a" }] });
  const loop: Loop = makeLoop([makeRound(0, "hld", { status: "live", startedAt: NOW })], { status: "live", startedAt: NOW });
  const saved = must(applyPatch(loop, { action: "workspace", round: 0, content: scene, language: null, text: "10k writes/s", elapsedSec: 40 }, at(40)));
  const ws = saved.rounds[0].workspace;
  assert.equal(ws.content, scene);
  assert.equal(ws.text, "10k writes/s");
  assert.equal(ws.snapshots.length, 1);
  assert.match(ws.snapshots[0].content, /Notes:\s*10k writes\/s/);
  assert.match(ws.snapshots[0].content, /Cache/);
  assert.doesNotMatch(ws.snapshots[0].content, /"elements"/);
});

test("a round with no workspace takes no workspace saves", () => {
  const loop: Loop = makeLoop([makeRound(0, "final", { status: "live", startedAt: NOW })], { status: "live", startedAt: NOW });
  assert.match(refused(applyPatch(loop, { action: "workspace", round: 0, content: "x", language: null }, at(0))), /no workspace/i);
});
