import { test } from "node:test";
import assert from "node:assert/strict";
import { SentenceSplitter, toSpeech, type SentenceEvent } from "../../lib/interview/interviewSentences";

/** Feed the chunks one by one, then end the stream; return everything that came out, in order. */
function run(chunks: string[]): SentenceEvent[] {
  const s = new SentenceSplitter();
  const out: SentenceEvent[] = [];
  for (const c of chunks) out.push(...s.push(c));
  out.push(...s.end());
  return out;
}
const texts = (ev: SentenceEvent[]) => ev.filter((e) => e.type === "sentence").map((e) => (e as { text: string }).text);
const flags = (ev: SentenceEvent[]) => ev.filter((e) => e.type === "control").map((e) => (e as { flag: string }).flag);

test("a streamed reply is cut into complete sentences as soon as each one is finished", () => {
  const s = new SentenceSplitter();
  assert.deepEqual(texts(s.push("That is a good start. Now tell me")), ["That is a good start."]);
  assert.deepEqual(texts(s.push(" about the cost? And")), ["Now tell me about the cost?"]);
  assert.deepEqual(texts(s.end()), ["And"]);
});

test("the same text in any chunking gives the same sentences", () => {
  const whole = "Okay. Walk me through it, then tell me the cost! Why a hash map? Fine.";
  const expected = ["Okay.", "Walk me through it, then tell me the cost!", "Why a hash map?", "Fine."];
  assert.deepEqual(texts(run([whole])), expected);
  assert.deepEqual(texts(run(whole.split(""))), expected); // one character at a time
  assert.deepEqual(texts(run(whole.split(/(?<= )/))), expected); // word by word
});

test("a question or exclamation mark ends the sentence at once, a full stop waits for what follows", () => {
  const s = new SentenceSplitter();
  assert.deepEqual(texts(s.push("Why a hash map?")), ["Why a hash map?"]);
  assert.deepEqual(texts(s.push(" Because")), []);
  assert.deepEqual(texts(s.push(" it is fast.")), []); // "fast." could still become "fast.5": not yet
  assert.deepEqual(texts(s.push(" Next")), ["Because it is fast."]);
});

test("abbreviations, decimals and complexity notation do not end a sentence", () => {
  assert.deepEqual(texts(run(["Use a map, e.g. a HashMap, for lookups. Is it fast?"])), ["Use a map, for example a HashMap, for lookups.", "Is it fast?"]);
  assert.deepEqual(texts(run(["That takes 3.5 seconds on average. Why?"])), ["That takes 3.5 seconds on average.", "Why?"]);
  assert.deepEqual(texts(run(["It is O(n log n) in the worst case. Agreed?"])), ["It is O of n log n in the worst case.", "Agreed?"]);
  assert.deepEqual(texts(run(["A map vs. a list matters here. Which one?"])), ["A map versus a list matters here.", "Which one?"]);
});

test("[[END_ROUND]] is stripped from the speech and reported as a control flag after the sentence before it", () => {
  const ev = run(["Thanks, that is all for this round. [[END_ROUND]]"]);
  assert.deepEqual(texts(ev), ["Thanks, that is all for this round."]);
  assert.deepEqual(flags(ev), ["END_ROUND"]);
  assert.equal(ev[ev.length - 1].type, "control"); // the flag comes last
});

test("the marker can arrive in pieces and without a space before it", () => {
  for (const chunks of [["Thanks for your time.[[END", "_ROUND]]"], ["Thanks for your time. [", "[END_ROUND", "]]"], ["Thanks for your time[[END_ROUND]]"]]) {
    const ev = run(chunks);
    assert.deepEqual(texts(ev).join(" ").replace(/\.$/, ""), "Thanks for your time", JSON.stringify(chunks));
    assert.deepEqual(flags(ev), ["END_ROUND"], JSON.stringify(chunks));
    assert.ok(!texts(ev).some((t) => t.includes("[") || t.includes("END_ROUND")));
  }
});

test("a bracket that is not the marker is kept as ordinary text", () => {
  assert.deepEqual(texts(run(["Use an array [1, 2, 3] first. Then?"])), ["Use an array [1, 2, 3] first.", "Then?"]);
});

test("code fences never reach speech, even when the fence is split across chunks", () => {
  const whole = "Here is a hint:\n```java\nint x = map.get(k);\n```\nDoes that help?";
  for (const chunks of [[whole], whole.split(""), ["Here is a hint:\n``", "`java\nint x = 1;\n`", "``\nDoes that help?"]]) {
    const out = texts(run(chunks));
    assert.ok(out.every((t) => !t.includes("int x") && !t.includes("`")), JSON.stringify(out));
    assert.equal(out[out.length - 1], "Does that help?");
  }
});

test("an unfinished fence at the end of the stream is dropped", () => {
  assert.deepEqual(texts(run(["Look at this. ```java\nint x"])), ["Look at this."]);
});

test("markdown marks are removed but the words stay", () => {
  assert.deepEqual(texts(run(["**Good** point, use `HashMap` here. See [the docs](https://example.com) too."])), ["Good point, use HashMap here.", "See the docs too."]);
  assert.deepEqual(texts(run(["# Plan\nFirst idea.\n- one thing\n- another thing\n1. last thing"])), ["Plan", "First idea.", "one thing", "another thing", "last thing"]);
});

test("pieces with no words in them are never spoken", () => {
  assert.deepEqual(texts(run(["... — ?! Okay. ..."])), ["Okay."]);
  assert.deepEqual(texts(run(["   \n\n  "])), []);
});

test("a very long run-on is cut at a space instead of waiting forever", () => {
  const long = Array.from({ length: 80 }, (_, i) => `word${i}`).join(" "); // about 500 characters, no punctuation
  const out = texts(run([long]));
  assert.ok(out.length >= 2);
  assert.ok(out.every((t) => t.length <= 300));
  assert.equal(out.join(" "), long);
});

test("toSpeech spells out what a voice would stumble on", () => {
  assert.equal(toSpeech("O(n) time and O(1) space"), "O of n time and O of 1 space");
  assert.equal(toSpeech("Fast & simple, about 50% of cases"), "Fast and simple, about 50 percent of cases");
  assert.equal(toSpeech("e.g. a map, i.e. a hash table"), "for example a map, that is a hash table");
});

test("the first sentence of a reply is cut at a clause break so the voice can start sooner", () => {
  const whole = "Okay, that makes sense to me, so walk me through the cost now, step by step. Then tell me, in your own words, why it holds.";
  const expected = ["Okay, that makes sense to me,", "so walk me through the cost now, step by step.", "Then tell me, in your own words, why it holds."];
  assert.deepEqual(texts(run([whole])), expected); // only the first sentence is cut, and only once
  assert.deepEqual(texts(run(whole.split(""))), expected);
  assert.deepEqual(texts(run(whole.split(/(?<= )/))), expected);
});

test("a clause break is used only when enough words stay on both sides", () => {
  assert.deepEqual(texts(run(["Okay, that makes sense. Next."])), ["Okay, that makes sense.", "Next."]); // too few words before the comma
  assert.deepEqual(texts(run(["That makes sense to me now, thanks."])), ["That makes sense to me now, thanks."]); // too few after it
  assert.deepEqual(texts(run(["That makes sense to me now, thanks. Go on."])), ["That makes sense to me now, thanks.", "Go on."]);
  assert.deepEqual(texts(run(["Why did you pick a hash map here, and what does it cost?"])), ["Why did you pick a hash map here,", "and what does it cost?"]);
});

test("commas inside a code span or brackets are not clause breaks", () => {
  const out = texts(run(["Use `foo(a, b, c, d, e, f, g)` for the lookup here, then explain it to me please."]));
  assert.deepEqual(out, ["Use foo(a, b, c, d, e, f, g) for the lookup here,", "then explain it to me please."]);
  assert.deepEqual(texts(run(["Take the list (one, two, three, four, five, six) as given, then sort it for me."])), ["Take the list (one, two, three, four, five, six) as given,", "then sort it for me."]);
});

test("a reply that starts with a control marker or a code block still cuts its first spoken sentence", () => {
  const out = texts(run(["```\ncode, here, now\n```\nAlright, so that is the idea we agreed on, now defend it against the alternative."]));
  assert.deepEqual(out, ["Alright, so that is the idea we agreed on,", "now defend it against the alternative."]);
});
