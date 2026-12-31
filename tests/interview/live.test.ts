import { test } from "node:test";
import assert from "node:assert/strict";
import {
  NUDGE_AFTER_MS,
  THINK_QUIET_MS,
  initialLive,
  interviewerText,
  reduce,
  replyInProgress,
  ringFraction,
  spokenPart,
  type LiveEffect,
  type LiveEvent,
  type LiveState,
} from "../../lib/interview/interviewLive";

/** Feed events in order; return the final state and every effect that came out, in order. */
function run(events: LiveEvent[], from: LiveState = initialLive({ patienceMs: 3000 })) {
  let state = from;
  const effects: LiveEffect[] = [];
  for (const e of events) {
    const r = reduce(state, e);
    state = r.state;
    effects.push(...r.effects);
  }
  return { state, effects };
}
const kinds = (fx: LiveEffect[]) => fx.map((e) => e.type);

const S1 = "Okay, let's start with a quick one.";
const S2 = "How would you find two numbers that add up to a target?";

/** The interviewer has opened a reply, both sentences are in and the first one is playing. */
const speaking: LiveEvent[] = [
  { type: "round.start", at: 0 },
  { type: "reply.open", turn: 1 },
  { type: "sentence", text: S1 },
  { type: "sentence", text: S2 },
  { type: "play.start", at: 1500 },
];

test("a round starts idle and the opening request puts the interviewer to thinking", () => {
  const s0 = initialLive({ patienceMs: 3000 });
  assert.equal(s0.mode, "idle");
  const { state, effects } = run([{ type: "round.start", at: 0 }]);
  assert.equal(state.mode, "thinking");
  assert.deepEqual(effects, [{ type: "ask", event: "start" }]);
});

test("a reply goes thinking, speaking, then listening once the last sentence has been heard, and is confirmed whole", () => {
  const a = run(speaking);
  assert.equal(a.state.mode, "speaking");
  assert.equal(a.state.captions.interviewer, S1);
  const b = run(
    [
      { type: "played", at: 3000 },
      { type: "play.start", at: 3100 },
      { type: "reply.done", at: 3200 }, // the stream ends while the last sentence is still playing
    ],
    a.state,
  );
  assert.equal(b.state.mode, "speaking");
  assert.equal(b.state.captions.interviewer, `${S1} ${S2}`); // the caption keeps the whole reply, not only the sentence now playing
  assert.deepEqual(b.effects, []);
  const c = run([{ type: "played", at: 6000 }], b.state);
  assert.equal(c.state.mode, "listening");
  assert.deepEqual(c.effects, [{ type: "confirm", turn: 1, spoken: `${S1} ${S2}`, t0: 1500, t1: 6000, bargeIn: false }]);
});

test("the reply may also finish streaming before anything is audible, or be empty", () => {
  const { state, effects } = run([
    { type: "round.start", at: 0 },
    { type: "reply.open", turn: 1 },
    { type: "reply.done", at: 900 },
  ]);
  assert.equal(state.mode, "listening");
  assert.deepEqual(kinds(effects), ["ask"]); // nothing was said, nothing to confirm
});

test("my turn: speech, phrases, silence and the end of the turn", () => {
  const listening = run([...speaking, { type: "played", at: 3000 }, { type: "play.start", at: 3100 }, { type: "played", at: 6000 }, { type: "reply.done", at: 6000 }]).state;
  assert.equal(listening.mode, "listening");
  const { state, effects } = run(
    [
      { type: "speech.start", at: 7000 },
      { type: "phrase", text: "so I would use a hash map", at: 8500 },
      { type: "phrase", text: "to store the index", at: 10000 },
      { type: "turn.end", at: 13000 },
    ],
    listening,
  );
  assert.equal(state.mode, "thinking");
  assert.deepEqual(effects, [{ type: "submit", bargeIn: false }]);
  assert.equal(state.captions.me, "so I would use a hash map to store the index");
  assert.equal(state.me.speaking, false);
});

test("a turn end with nothing said is ignored", () => {
  const listening = run([{ type: "round.start", at: 0 }, { type: "reply.open", turn: 1 }, { type: "reply.done", at: 500 }]).state;
  const { state, effects } = run([{ type: "turn.end", at: 4000 }], listening);
  assert.equal(state.mode, "listening");
  assert.deepEqual(effects, []);
});

test("barge-in cuts the interviewer to the words actually spoken and marks my turn", () => {
  const playing = run([...speaking, { type: "played", at: 3000 }, { type: "play.start", at: 3100 }]).state; // second sentence has started
  const { state, effects } = run([{ type: "speech.start", at: 4000, fraction: 0.5 }], playing);
  assert.equal(state.mode, "listening");
  assert.equal(state.me.speaking, true);
  assert.equal(state.me.bargeIn, true);
  assert.equal(state.reply, null);
  assert.deepEqual(effects, [
    { type: "cut" },
    { type: "confirm", turn: 1, spoken: `${S1} ${spokenPart(S2, 0.5)}`, t0: 1500, t1: 4000, bargeIn: true },
  ]);
  assert.equal(spokenPart(S2, 0.5), "How would you find two numbers");
  // my finished turn carries the flag once, the next one does not
  const sent = run(
    [
      { type: "phrase", text: "wait, can the array be empty", at: 4800 },
      { type: "turn.end", at: 8000 },
    ],
    state,
  );
  assert.deepEqual(sent.effects, [{ type: "submit", bargeIn: true }]);
  const next = run([{ type: "reply.open", turn: 3 }, { type: "reply.done", at: 8500 }, { type: "speech.start", at: 9000 }, { type: "turn.end", at: 9100 }], sent.state);
  assert.equal(next.state.me.bargeIn, false);
});

test("barge-in before a single word was heard cuts but confirms nothing", () => {
  const { state, effects } = run([...speaking, { type: "speech.start", at: 1600, fraction: 0.02 }]);
  assert.equal(state.me.bargeIn, true);
  assert.deepEqual(kinds(effects.slice(1)), ["cut"]); // effects[0] is the opening request
});

test("talking while the interviewer is still thinking drops the reply that was coming", () => {
  const { state, effects } = run([
    { type: "round.start", at: 0 },
    { type: "reply.open", turn: 1 },
    { type: "sentence", text: S1 },
    { type: "speech.start", at: 700 },
  ]);
  assert.equal(state.mode, "listening");
  assert.equal(state.reply, null);
  assert.equal(state.me.bargeIn, false);
  assert.deepEqual(kinds(effects), ["ask", "cut"]);
});

test("the still-listening ring fills with silence up to the patience, and resets when I speak again", () => {
  const listening = run([{ type: "round.start", at: 0 }, { type: "reply.open", turn: 1 }, { type: "reply.done", at: 500 }]).state;
  assert.equal(ringFraction(listening), 0);
  const quiet = run([{ type: "speech.start", at: 1000 }, { type: "phrase", text: "hmm", at: 1500 }, { type: "silence", ms: 1500 }], listening);
  assert.equal(ringFraction(quiet.state), 0.5);
  assert.equal(ringFraction(run([{ type: "silence", ms: 6000 }], quiet.state).state), 1); // never past full
  assert.equal(ringFraction(run([{ type: "phrase", text: "so", at: 4000 }], quiet.state).state), 0);
  assert.equal(ringFraction(run([{ type: "turn.end", at: 4000 }], quiet.state).state), 0);
  // the ring belongs to listening: it is empty while the interviewer talks
  assert.equal(ringFraction(run(speaking).state), 0);
});

test("after a long silence the interviewer gets to say one nudge, then waits for me", () => {
  const listening = run([{ type: "round.start", at: 0 }, { type: "reply.open", turn: 1 }, { type: "reply.done", at: 1000 }]).state;
  assert.deepEqual(run([{ type: "tick", at: 1000 + NUDGE_AFTER_MS - 1 }], listening).effects, []);
  const nudged = run([{ type: "tick", at: 1000 + NUDGE_AFTER_MS }], listening);
  assert.deepEqual(nudged.effects, [{ type: "ask", event: "nudge" }]);
  assert.equal(nudged.state.mode, "thinking");
  // one nudge per silence, even if the clock keeps ticking while the nudge is on its way
  assert.deepEqual(run([{ type: "tick", at: 30000 }], nudged.state).effects, []);
  // after the nudge was spoken, a second nudge needs a new full silence
  const spoken = run(
    [
      { type: "reply.open", turn: 3 },
      { type: "sentence", text: "Take your time." },
      { type: "play.start", at: 10000 },
      { type: "played", at: 11000 },
      { type: "reply.done", at: 11000 },
    ],
    nudged.state,
  );
  assert.equal(spoken.state.mode, "listening");
  assert.deepEqual(run([{ type: "tick", at: 11000 + NUDGE_AFTER_MS - 1 }], spoken.state).effects, []);
  assert.deepEqual(run([{ type: "tick", at: 11000 + NUDGE_AFTER_MS }], spoken.state).effects, [{ type: "ask", event: "nudge" }]);
});

test("working in the editor or talking counts as activity and holds the nudge back", () => {
  const listening = run([{ type: "round.start", at: 0 }, { type: "reply.open", turn: 1 }, { type: "reply.done", at: 1000 }]).state;
  const typing = run([{ type: "activity", at: 7000 }], listening).state;
  assert.deepEqual(run([{ type: "tick", at: 7000 + NUDGE_AFTER_MS - 1 }], typing).effects, []);
  assert.deepEqual(run([{ type: "tick", at: 7000 + NUDGE_AFTER_MS }], typing).effects, [{ type: "ask", event: "nudge" }]);
  // no nudge while I am in the middle of a sentence
  const talking = run([{ type: "speech.start", at: 5000 }], listening).state;
  assert.deepEqual(run([{ type: "tick", at: 60000 }], talking).effects, []);
});

test("'I need a minute' asks the interviewer to acknowledge and silences nudges for 90 seconds", () => {
  const listening = run([{ type: "round.start", at: 0 }, { type: "reply.open", turn: 1 }, { type: "reply.done", at: 1000 }]).state;
  const asked = run([{ type: "request", kind: "think", at: 10000 }], listening);
  assert.deepEqual(asked.effects, [{ type: "ask", event: "think" }]);
  assert.equal(asked.state.mode, "thinking");
  const acknowledged = run(
    [
      { type: "reply.open", turn: 3 },
      { type: "sentence", text: "Sure, take your time." },
      { type: "play.start", at: 10500 },
      { type: "played", at: 12000 },
      { type: "reply.done", at: 12000 },
    ],
    asked.state,
  ).state;
  assert.equal(acknowledged.mode, "listening");
  assert.equal(acknowledged.quietUntil, 10000 + THINK_QUIET_MS);
  assert.deepEqual(run([{ type: "tick", at: 30000 }], acknowledged).effects, []);
  assert.deepEqual(run([{ type: "tick", at: 10000 + THINK_QUIET_MS - 1 }], acknowledged).effects, []);
  assert.deepEqual(run([{ type: "tick", at: 10000 + THINK_QUIET_MS }], acknowledged).effects, [{ type: "ask", event: "nudge" }]);
});

test("hint and repeat are requests like any other; asking while the interviewer talks cuts it first", () => {
  const listening = run([{ type: "round.start", at: 0 }, { type: "reply.open", turn: 1 }, { type: "reply.done", at: 1000 }]).state;
  assert.deepEqual(run([{ type: "request", kind: "hint", at: 5000 }], listening).effects, [{ type: "ask", event: "hint" }]);
  const mid = run([...speaking, { type: "request", kind: "repeat", at: 2500, fraction: 0.5 }]);
  assert.deepEqual(mid.effects.slice(1), [
    { type: "cut" },
    { type: "confirm", turn: 1, spoken: spokenPart(S1, 0.5), t0: 1500, t1: 2500, bargeIn: false },
    { type: "ask", event: "repeat" },
  ]);
  assert.equal(mid.state.mode, "thinking");
});

test("pause freezes the room, resume brings it back with a fresh silence clock", () => {
  const listening = run([{ type: "round.start", at: 0 }, { type: "reply.open", turn: 1 }, { type: "reply.done", at: 1000 }]).state;
  const paused = run([{ type: "pause", at: 2000 }], listening).state;
  assert.equal(paused.mode, "idle");
  assert.equal(paused.paused, true);
  assert.deepEqual(run([{ type: "tick", at: 99000 }, { type: "speech.start", at: 99100 }, { type: "request", kind: "hint", at: 99200 }], paused).effects, []);
  const back = run([{ type: "resume", at: 120000 }], paused).state;
  assert.equal(back.mode, "listening");
  assert.deepEqual(run([{ type: "tick", at: 120000 + NUDGE_AFTER_MS - 1 }], back).effects, []);
  // pausing in the middle of a sentence keeps what was said, and it was not an interruption
  const mid = run([...speaking, { type: "pause", at: 2000, fraction: 0.5 }]);
  assert.deepEqual(mid.effects.slice(1), [{ type: "cut" }, { type: "confirm", turn: 1, spoken: spokenPart(S1, 0.5), t0: 1500, t1: 2000, bargeIn: false }]);
  assert.equal(mid.state.mode, "idle");
});

test("a failed reply goes back to listening with the message, keeping any words that were heard", () => {
  const { state, effects } = run([...speaking, { type: "played", at: 3000 }, { type: "reply.error", message: "The interviewer did not answer.", at: 3200 }]);
  assert.equal(state.mode, "listening");
  assert.equal(state.error, "The interviewer did not answer.");
  assert.deepEqual(effects.slice(1), [{ type: "cut" }, { type: "confirm", turn: 1, spoken: S1, t0: 1500, t1: 3200, bargeIn: false }]);
  // the next thing that happens clears the message
  assert.equal(run([{ type: "speech.start", at: 4000 }], state).state.error, null);
});

test("spokenPart keeps whole words only", () => {
  assert.equal(spokenPart(S2, 0), "");
  assert.equal(spokenPart(S2, 0.01), "");
  assert.equal(spokenPart(S2, 1), S2);
  assert.equal(spokenPart(S2, 5), S2); // out of range is clamped
  assert.equal(spokenPart(S2, -1), "");
  assert.equal(spokenPart("One two three four.", 0.5), "One two");
});

test("when the clock runs out mid-sentence the interviewer finishes it, then is told the time is up", () => {
  const during = run([...speaking, { type: "request", kind: "end-time", at: 2000 }]);
  assert.deepEqual(kinds(during.effects), ["ask"]); // only the opening request: nothing was cut and nothing sent yet
  assert.equal(during.state.mode, "speaking");
  const after = run(
    [
      { type: "played", at: 3000 },
      { type: "play.start", at: 3100 },
      { type: "played", at: 6000 },
      { type: "reply.done", at: 6000 },
    ],
    during.state,
  );
  assert.deepEqual(kinds(after.effects), ["confirm", "ask"]);
  assert.deepEqual(after.effects[1], { type: "ask", event: "end-time" });
  assert.equal(after.state.mode, "thinking");
  // with nobody talking it is sent at once
  const idle = run([{ type: "round.start", at: 0 }, { type: "reply.open", turn: 1 }, { type: "reply.done", at: 500 }, { type: "request", kind: "end-time", at: 9000 }]);
  assert.deepEqual(idle.effects.slice(1), [{ type: "ask", event: "end-time" }]);
});

test("a round that was already under way starts by listening, asking the interviewer nothing", () => {
  const { state, effects } = run([{ type: "listen", at: 500 }]);
  assert.equal(state.mode, "listening");
  assert.deepEqual(effects, []);
  assert.deepEqual(run([{ type: "tick", at: 500 + NUDGE_AFTER_MS - 1 }], state).effects, []);
  assert.deepEqual(run([{ type: "tick", at: 500 + NUDGE_AFTER_MS }], state).effects, [{ type: "ask", event: "nudge" }]);
});

// ---- the words follow the voice ----------------------------------------------------------------------------------

type Confirm = Extract<LiveEffect, { type: "confirm" }>;
const confirmOf = (fx: LiveEffect[]) => fx.find((e): e is Confirm => e.type === "confirm");

test("the words follow the voice: the sentences heard, plus the part of the playing one the voice has reached", () => {
  const a = run(speaking).state; // S1 is playing
  assert.equal(interviewerText(a, 0), "");
  assert.equal(interviewerText(a, 0.5), spokenPart(S1, 0.5));
  assert.equal(interviewerText(a, 1), S1);
  const b = run([{ type: "played", at: 3000 }], a).state; // between two sentences: S1 whole, S2 not started
  assert.equal(interviewerText(b, 0), S1);
  const c = run([{ type: "play.start", at: 3100 }], b).state;
  assert.equal(interviewerText(c, 0), S1);
  assert.equal(interviewerText(c, 0.5), `${S1} ${spokenPart(S2, 0.5)}`);
  const d = run([{ type: "reply.done", at: 3200 }, { type: "played", at: 6000 }], c).state; // over: the whole reply stays
  assert.equal(d.reply, null);
  assert.equal(interviewerText(d, 0), `${S1} ${S2}`);
});

test("a reply is in progress from its first audible sentence until it ends or is cut", () => {
  const waiting = run([{ type: "round.start", at: 0 }, { type: "reply.open", turn: 1 }, { type: "sentence", text: S1 }]).state;
  assert.equal(replyInProgress(waiting), false, "words that cannot be heard yet are not shown");
  const a = run([{ type: "play.start", at: 1500 }], waiting).state;
  assert.equal(replyInProgress(a), true);
  assert.equal(replyInProgress(run([{ type: "played", at: 3000 }, { type: "reply.done", at: 3100 }], a).state), false);
  assert.equal(replyInProgress(run([{ type: "speech.start", at: 2000, fraction: 0.4 }], a).state), false);
});

test("whenever the interviewer is cut, the caption is the words that were heard, the same words that are recorded", () => {
  const playing = run([...speaking, { type: "played", at: 3000 }, { type: "play.start", at: 3100 }]).state; // S2 is playing
  const cuts: [string, LiveEvent][] = [
    ["I interrupt", { type: "speech.start", at: 4000, fraction: 0.5 }],
    ["a hint", { type: "request", kind: "hint", at: 4000, fraction: 0.5 }],
    ["pause", { type: "pause", at: 4000, fraction: 0.5 }],
  ];
  for (const [what, ev] of cuts) {
    const r = run([ev], playing);
    assert.equal(confirmOf(r.effects)?.spoken, `${S1} ${spokenPart(S2, 0.5)}`, what);
    assert.equal(r.state.captions.interviewer, confirmOf(r.effects)?.spoken, what);
  }
  const failed = run([{ type: "reply.error", message: "x", at: 4000 }], playing); // no audio position known: only sentences heard to the end
  assert.equal(failed.state.captions.interviewer, S1);
  assert.equal(confirmOf(failed.effects)?.spoken, S1);
});

test("cut before the first word, the caption is empty and nothing is recorded", () => {
  const r = run([{ type: "speech.start", at: 1600, fraction: 0 }], run(speaking).state);
  assert.equal(confirmOf(r.effects), undefined);
  assert.equal(r.state.captions.interviewer, "");
});

test("a request while nobody is talking leaves the last words on screen", () => {
  const done = run([...speaking, { type: "played", at: 3000 }, { type: "play.start", at: 3100 }, { type: "played", at: 6000 }, { type: "reply.done", at: 6000 }]).state;
  assert.equal(done.captions.interviewer, `${S1} ${S2}`);
  assert.equal(run([{ type: "request", kind: "repeat", at: 7000 }], done).state.captions.interviewer, `${S1} ${S2}`);
  assert.equal(run([{ type: "speech.start", at: 7000 }], done).state.captions.interviewer, `${S1} ${S2}`);
});
