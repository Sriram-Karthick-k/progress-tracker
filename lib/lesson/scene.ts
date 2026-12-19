// Turning a lesson into scenes: apply the operations of steps 0..N to an empty scene. Pure, so it runs the same in the
// validator, the tests and the player.

import type { Lesson, Op, Scene, SceneNode } from "./types";

export const emptyScene = (): Scene => ({ nodes: [] });

/** The props an operation may set, per kind (the validator rejects the rest). */
export const PROPS: Record<SceneNode["kind"], readonly string[]> = {
  box: ["value", "label", "caption", "tone"],
  pointer: ["at", "label", "tone"],
  band: ["from", "to", "level", "label", "tone"],
  text: ["text", "tone"],
  chip: ["label", "value", "tone"],
  component: ["label", "icon", "col", "row", "sub", "count", "tone"],
  link: ["from", "to", "label", "dashed", "arrows", "tone"],
  packet: ["at", "label", "tone"],
  node: ["label", "x", "y", "shape", "sub", "tone"],
  edge: ["from", "to", "label", "arrows", "dashed", "tone"],
  cell: ["text", "row", "col", "tone"],
  shape: ["shape", "x", "y", "w", "h", "x2", "y2", "text", "dashed", "tone"],
};

/** The ids a node points at (boxes, nodes or cells for pointers; boxes for bands; components for links and packets; nodes for edges). */
export const refsOf = (n: SceneNode): string[] => (n.kind === "pointer" || n.kind === "packet" ? [n.at] : n.kind === "band" || n.kind === "link" || n.kind === "edge" ? [n.from, n.to] : []);

/** One operation applied to a scene (a new scene; the old one is left alone). Removing a box also removes what pointed at it. */
export function applyOp(scene: Scene, op: Op): Scene {
  const at = scene.nodes.findIndex((n) => n.id === op.id);
  if (op.gone) {
    if (at < 0) return scene;
    const nodes = scene.nodes.filter((n) => n.id !== op.id && !refsOf(n).includes(op.id));
    return { nodes };
  }
  const { id, kind, gone: _gone, ...props } = op;
  if (at < 0) {
    if (!kind) return scene; // nothing to create; the validator reports it
    const node = { id, kind, ...normalise(kind, props) } as SceneNode;
    return { nodes: [...scene.nodes, node] };
  }
  const nodes = scene.nodes.slice();
  nodes[at] = { ...nodes[at], ...normalise(nodes[at].kind, props) } as SceneNode;
  return { nodes };
}

/** Numbers are fine where text is meant (a chip's value, a node's label, an edge's weight, a cell): the scene keeps text. */
const TEXT_PROPS: Partial<Record<SceneNode["kind"], readonly string[]>> = {
  chip: ["value"],
  node: ["label", "sub"],
  edge: ["label"],
  cell: ["text"],
  shape: ["text"],
};
function normalise(kind: SceneNode["kind"], props: Record<string, unknown>): Record<string, unknown> {
  const keys = TEXT_PROPS[kind];
  if (!keys) return props;
  const out = { ...props };
  for (const k of keys) if (typeof out[k] === "number") out[k] = String(out[k]);
  return out;
}

/** The scene as it is after step `upTo` (inclusive). */
export function sceneAt(lesson: Pick<Lesson, "steps">, upTo: number): Scene {
  let scene = emptyScene();
  const last = Math.min(upTo, lesson.steps.length - 1);
  for (let i = 0; i <= last; i++) for (const op of lesson.steps[i].ops) scene = applyOp(scene, op);
  return scene;
}

export const boxesOf = (scene: Scene) => scene.nodes.filter((n): n is Extract<SceneNode, { kind: "box" }> => n.kind === "box");
export const componentsOf = (scene: Scene) => scene.nodes.filter((n): n is Extract<SceneNode, { kind: "component" }> => n.kind === "component");
export const linksOf = (scene: Scene) => scene.nodes.filter((n): n is Extract<SceneNode, { kind: "link" }> => n.kind === "link");
export const packetsOf = (scene: Scene) => scene.nodes.filter((n): n is Extract<SceneNode, { kind: "packet" }> => n.kind === "packet");
export const nodesOf = (scene: Scene) => scene.nodes.filter((n): n is Extract<SceneNode, { kind: "node" }> => n.kind === "node");
export const edgesOf = (scene: Scene) => scene.nodes.filter((n): n is Extract<SceneNode, { kind: "edge" }> => n.kind === "edge");
export const cellsOf = (scene: Scene) => scene.nodes.filter((n): n is Extract<SceneNode, { kind: "cell" }> => n.kind === "cell");
export const shapesOf = (scene: Scene) => scene.nodes.filter((n): n is Extract<SceneNode, { kind: "shape" }> => n.kind === "shape");

/** The scene after every step, computed in one pass (the video draws a step from the scene before it and its own). */
export function allScenes(lesson: Pick<Lesson, "steps">): Scene[] {
  let scene = emptyScene();
  return lesson.steps.map((step) => {
    for (const op of step.ops) scene = applyOp(scene, op);
    return scene;
  });
}
