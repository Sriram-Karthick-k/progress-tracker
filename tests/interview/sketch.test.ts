import { test } from "node:test";
import assert from "node:assert/strict";
import { SKETCH_STARTER, diagramOf } from "../../lib/interview/interviewSketch";

test("a fenced mermaid block is found among the notes", () => {
  const text = "Notes first\n\n```mermaid\nclassDiagram\n  class A\n  A --> B\n```\n\nand more notes";
  assert.equal(diagramOf(text), "classDiagram\n  class A\n  A --> B");
});

test("the first diagram wins when there are two", () => {
  assert.equal(diagramOf("```mermaid\nclassDiagram\n class A\n```\n```mermaid\nclassDiagram\n class B\n```"), "classDiagram\n class A");
});

test("a block that is still being typed (no closing fence) is drawn from what is there", () => {
  assert.equal(diagramOf("```mermaid\nclassDiagram\n  class A"), "classDiagram\n  class A");
});

test("text that is only a diagram counts, plain notes do not", () => {
  assert.equal(diagramOf("  classDiagram\n  class A  "), "classDiagram\n  class A");
  assert.equal(diagramOf("I would start with an Order class and a Payment class"), null);
  assert.equal(diagramOf(""), null);
  assert.equal(diagramOf("```mermaid\n```"), null);
});

test("the starter has a diagram in it", () => {
  assert.ok(diagramOf(SKETCH_STARTER)?.startsWith("classDiagram"));
});
