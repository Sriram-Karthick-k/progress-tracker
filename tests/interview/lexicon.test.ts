import { test } from "node:test";
import assert from "node:assert/strict";
import {
  countApologies,
  countCertainty,
  countFillers,
  countHedges,
  countSelfCorrections,
  markSpans,
  lexicalCounts,
  liveMood,
  tokenize,
  wordCount,
} from "../../lib/interview/interviewLexicon";

test("tokenize lowercases, drops punctuation, keeps apostrophes and hyphenated words whole", () => {
  assert.deepEqual(tokenize("Um, I’m NOT sure -- uh-huh!"), ["um", "i'm", "not", "sure", "uh-huh"]);
  assert.deepEqual(tokenize(""), []);
});

test("wordCount counts words, not whitespace", () => {
  assert.equal(wordCount("one two  three\nfour"), 4);
  assert.equal(wordCount("   "), 0);
});

test("fillers: um, uh, you know are counted; words that merely contain them are not", () => {
  assert.equal(countFillers("Um, I think we could, you know, use a map, uh, for lookups."), 3);
  assert.equal(countFillers("The umbrella and the thinker"), 0);
  assert.equal(countFillers("Hmm. Mmm. Erm."), 3);
  assert.equal(countFillers("uh-huh"), 0);
});

test("hedges: single words and multi-word phrases, each occurrence once", () => {
  assert.equal(countHedges("I think maybe we could use a heap."), 2);
  assert.equal(countHedges("It is sort of like a queue, kind of."), 2);
  assert.equal(countHedges("I’m not sure about the complexity."), 1);
  assert.equal(countHedges("sort of sort of sort of"), 3);
  assert.equal(countHedges("I am thinking about thinks"), 0);
});

test("certainty words are counted separately from hedges", () => {
  assert.equal(countCertainty("Obviously this is definitely O of n, for sure."), 3);
  assert.equal(countHedges("Obviously this is definitely O of n, for sure."), 0);
});

test("apologies", () => {
  assert.equal(countApologies("Sorry about that, my bad."), 2);
  assert.equal(countApologies("The sorrow of the sorting"), 0);
});

test("self-corrections: restarts and rephrasing markers", () => {
  assert.equal(countSelfCorrections("Let me redo that, no wait, I mean a deque."), 3);
  assert.equal(countSelfCorrections("Scratch that. Or rather, a stack."), 2);
  assert.equal(countSelfCorrections("I mean it is a plain array"), 1);
});

test("lexicalCounts bundles everything for one turn", () => {
  const c = lexicalCounts("Um, I think, sorry, let me redo that. Obviously a deque.");
  assert.deepEqual(c, { fillers: 1, hedges: 1, selfCorrections: 1, apologies: 1, certaintyWords: 1, wordCount: 11 });
});

test("empty text gives all zeros", () => {
  assert.deepEqual(lexicalCounts(""), { fillers: 0, hedges: 0, selfCorrections: 0, apologies: 0, certaintyWords: 0, wordCount: 0 });
});

test("markSpans cuts a turn into plain text and the fillers and hedges in it, without losing a character", () => {
  const text = "Um, I think a hash map works, you know? Maybe an umbrella of cases.";
  const parts = markSpans(text);
  assert.equal(parts.map((p) => p.text).join(""), text);
  assert.deepEqual(
    parts.filter((p) => p.kind).map((p) => [p.kind, p.text]),
    [["filler", "Um"], ["hedge", "I think"], ["filler", "you know"], ["hedge", "Maybe"]],
  );
  assert.deepEqual(markSpans("Nothing to see"), [{ text: "Nothing to see", kind: null }]);
  assert.deepEqual(markSpans(""), []);
  assert.equal(markSpans("I’m not sure, kind of").filter((p) => p.kind === "hedge").length, 2, "curly apostrophes and multi-word hedges");
});

test("markSpans marks the same words that the counters count", () => {
  const text = "uh well I guess um it might be, sort of, linear. You know, maybe not.";
  const parts = markSpans(text);
  assert.equal(parts.filter((p) => p.kind === "filler").length, countFillers(text));
  assert.equal(parts.filter((p) => p.kind === "hedge").length, countHedges(text));
});

test("liveMood gives a cautious one-word guess from my words, and nothing when there is too little to go on", () => {
  assert.equal(liveMood("Okay"), null);
  assert.equal(liveMood(""), null);
  assert.equal(liveMood("Definitely a hash map, this is clearly the right structure here."), "confident");
  assert.equal(liveMood("Um, maybe, I think, sort of a map, I am not sure, sorry."), "uncertain");
  assert.equal(liveMood("What if the input has duplicates? And how large can the array get?"), "curious");
  assert.equal(liveMood("I would walk the array once and store each value in a map."), "steady");
  assert.equal(liveMood("Um uh so I think we sort of loop and uh maybe check each one", { wpm: 190 }), "anxious", "fast and full of fillers");
  assert.equal(liveMood("I would walk the array once and store each value in a map.", { wpm: 70 }), "flat", "slow and without any lift");
});
