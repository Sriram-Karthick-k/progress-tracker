import { test } from "node:test";
import assert from "node:assert/strict";
import { HINT_MAX, VOCAB, vocabFor } from "../../lib/interview/interviewVocab";
import { ROUND_TYPES } from "../../lib/interview/interviewTypes";

test("every round type has words, and a list never exceeds what the engine keeps", () => {
  for (const t of ROUND_TYPES) {
    const words = vocabFor(t);
    assert.ok(words.length > 5, t);
    assert.ok(words.length <= HINT_MAX, t);
    assert.ok(words.every((w) => w.length <= 60));
  }
});

test("my own words come first, once, whatever their case", () => {
  const words = vocabFor("final", ["Orders Service", "kafka", "orders service", "  "]);
  assert.deepEqual(words.slice(0, 2), ["Orders Service", "kafka"]);
  assert.equal(words.filter((w) => w.toLowerCase() === "kafka").length, 1);
});

test("a long list of mine cannot push the list past the limit", () => {
  const mine = Array.from({ length: 80 }, (_, i) => `project ${i}`);
  const words = vocabFor("hld", mine);
  assert.equal(words.length, HINT_MAX);
  assert.equal(words[0], "project 0");
});

test("the design rounds do not borrow the coding words", () => {
  assert.ok(!vocabFor("hld").includes("two pointers"));
  assert.ok(VOCAB.dsa.includes("two pointers"));
});
