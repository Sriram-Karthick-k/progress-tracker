import { test } from "node:test";
import assert from "node:assert/strict";
import { roundWork, sceneOf, scenarioOf } from "../../lib/interview/interviewWork";
import { makeRound } from "./fixtures";

const BRIEF = [
  "Design a parking lot.",
  "Low-level design round.",
  "Prepared scenario (say it in your own words): A mall has three levels.\nCars pay at a kiosk.",
  "Topics from the candidate's own study list that this exercises: Strategy.",
  "What a good answer shows: clean seams.",
].join("\n");

test("the scenario is read out of the hidden brief, and stops before the interviewer's marking notes", () => {
  assert.equal(scenarioOf(BRIEF), "A mall has three levels.\nCars pay at a kiosk.");
  assert.equal(scenarioOf("No question was prepared. Invent one yourself."), null);
  assert.equal(scenarioOf(undefined), null);
  assert.equal(scenarioOf("Prepared scenario (say it in your own words):   \nTopics from the candidate's own study list"), null);
});

test("a board keeps only what is not deleted, and an empty or broken one is null", () => {
  const kept = sceneOf(JSON.stringify({ elements: [{ id: "a", type: "rectangle" }, { id: "b", type: "arrow", isDeleted: true }] }));
  assert.equal(kept?.shapes, 1);
  assert.deepEqual(JSON.parse(kept!.scene), { elements: [{ id: "a", type: "rectangle" }] });
  assert.equal(sceneOf(JSON.stringify({ elements: [] })), null);
  assert.equal(sceneOf(JSON.stringify({ elements: [{ id: "x", isDeleted: true }] })), null);
  assert.equal(sceneOf("not json"), null);
  assert.equal(sceneOf(""), null);
  assert.equal(sceneOf(JSON.stringify([{ id: "a" }]))?.shapes, 1, "a bare list of elements is read too");
});

test("each kind of round gives back what was made in it", () => {
  const dsa = makeRound(0, "dsa", { topic: { kind: "problem", ref: "1", title: " 1. Two Sum ", hints: [] } });
  dsa.workspace = { kind: "code", language: "python", content: "def f(): pass", snapshots: [] };
  assert.deepEqual({ ...roundWork(dsa) }, { i: 0, type: "dsa", kind: "code", title: "1. Two Sum", scenario: null, language: "python", code: "def f(): pass", notes: "", diagram: null, scene: null, shapes: 0, empty: false });

  const lld = makeRound(1, "lld", { brief: BRIEF });
  lld.workspace = { kind: "text", language: null, content: "Notes\n```mermaid\nclassDiagram\n  class A\n```", snapshots: [] };
  const w = roundWork(lld);
  assert.equal(w.diagram, "classDiagram\n  class A");
  assert.equal(w.scenario, "A mall has three levels.\nCars pay at a kiosk.");

  const hld = makeRound(2, "hld", { brief: "x" });
  hld.workspace = { kind: "canvas", language: null, content: JSON.stringify({ elements: [{ id: "a" }] }), text: "10M users", snapshots: [] };
  const h = roundWork(hld);
  assert.equal(h.shapes, 1);
  assert.equal(h.notes, "10M users");
  assert.equal(h.empty, false);

  const talk = roundWork(makeRound(3, "final"));
  assert.equal(talk.empty, true);
  assert.equal(roundWork(makeRound(4, "dsa")).empty, true, "an untouched editor is empty");
});
