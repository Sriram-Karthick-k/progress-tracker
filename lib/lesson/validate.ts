// Checks a lesson (parsed JSON, anything) against the format in types.ts and the rules of content/lessons/AUTHORING.md.
// Every problem comes back as one sentence that says where it is and what to change, so an LLM author can fix its file
// from the list alone. Pure: used by the loader, the check script and the tests.

import { CANVAS, centreOfNode, nearOnSegment, nodeRadius } from "./canvas";
import { centreOf, GRID, linkLength } from "./diagram";
import { route } from "./graph";
import { applyOp, cellsOf, componentsOf, edgesOf, emptyScene, linksOf, nodesOf, packetsOf, PROPS, refsOf, shapesOf } from "./scene";
import { validateSlides } from "./slideValidate";
import { ICONS, KINDS, LIMITS, NODE_SHAPES, SHAPES, TONES, type AnyLesson, type Kind, type Lesson, type Op, type Scene, type SlideLesson } from "./types";

export type LessonCheck = { ok: true; lesson: AnyLesson } | { ok: false; errors: string[] };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isText = (v: unknown, max: number): v is string => typeof v === "string" && v.trim().length > 0 && v.length <= max;

export function validateLesson(input: unknown): LessonCheck {
  const errors: string[] = [];
  const bad = (msg: string) => errors.length < 30 && errors.push(msg);

  if (!isObj(input)) return { ok: false, errors: ["The lesson must be a JSON object."] };
  // a slide lesson is made usable rather than refused (lib/lesson/slideValidate.ts)
  if (input.version === 2) return validateSlides(input);
  if (input.version !== 1 && input.version !== 2) bad("`version` must be 2 (slides) or 1 (diagram steps).");
  if (typeof input.id !== "string" || !LIMITS.slugPattern.test(input.id)) bad("`id` must be a slug of lower-case words joined by dashes, the same as the file name.");
  if (!isText(input.title, LIMITS.title)) bad(`\`title\` is required, at most ${LIMITS.title} characters.`);
  if (!isText(input.summary, LIMITS.summary)) bad(`\`summary\` is required, one sentence of at most ${LIMITS.summary} characters.`);
  if (input.chips !== undefined) {
    const ok = Array.isArray(input.chips) && input.chips.length <= LIMITS.chips && input.chips.every((c) => isText(c, LIMITS.chip));
    if (!ok) bad(`\`chips\` is a list of at most ${LIMITS.chips} short strings (${LIMITS.chip} characters each).`);
  }

  if (input.recap !== undefined) {
    const ok = Array.isArray(input.recap) && input.recap.length >= LIMITS.recap[0] && input.recap.length <= LIMITS.recap[1] && input.recap.every((r) => isText(r, LIMITS.recapLine));
    if (!ok) bad(`\`recap\` is a list of ${LIMITS.recap[0]} to ${LIMITS.recap[1]} key points, written text of at most ${LIMITS.recapLine} characters each.`);
  }

  const steps = input.steps;
  if (!Array.isArray(steps) || steps.length < LIMITS.steps[0] || steps.length > LIMITS.steps[1]) {
    bad(`\`steps\` must be a list of ${LIMITS.steps[0]} to ${LIMITS.steps[1]} steps.`);
    return { ok: false, errors };
  }

  let scene: Scene = emptyScene();
  let drawn = false; // some scene had enough to draw: two boxes, two components, or two things on the canvas
  const ids = new Map<string, Kind>(); // every id ever used, with its kind: an id keeps its kind for the whole lesson
  steps.forEach((step, si) => {
    const before = scene; // the picture this step starts from
    const at = `Step ${si + 1}`;
    if (!isObj(step)) return bad(`${at} must be an object with \`say\` and \`ops\`.`);
    if (!isText(step.say, LIMITS.say)) bad(`${at}: \`say\` is required, at most ${LIMITS.say} characters.`);
    else if (LIMITS.unspeakable.test(step.say)) bad(`${at}: \`say\` has a symbol the voice reads badly (${step.say.match(LIMITS.unspeakable)![0]}). Write it in words: "times", "equals", "less than", "O of n".`);
    if (!Array.isArray(step.ops)) return bad(`${at}: \`ops\` must be a list (it may be empty).`);

    step.ops.forEach((op, oi) => {
      const where = `${at}, op ${oi + 1}`;
      if (!isObj(op) || typeof op.id !== "string") return bad(`${where}: every operation needs an \`id\`.`);
      if (!LIMITS.idPattern.test(op.id)) return bad(`${where}: id "${op.id}" must start with a letter and use only lower-case letters, digits and dashes (at most 24).`);

      const existing = scene.nodes.find((n) => n.id === op.id);
      if (op.gone === true) {
        if (!existing) bad(`${where}: "${op.id}" is removed but does not exist at this point.`);
        const extra = Object.keys(op).filter((k) => k !== "id" && k !== "gone");
        if (extra.length) bad(`${where}: a removal is only \`{ id, gone: true }\`, not ${extra.join(", ")}.`);
        scene = applyOp(scene, op as Op);
        return;
      }

      const kind = (existing?.kind ?? op.kind) as Kind | undefined;
      if (!existing && !op.kind) return bad(`${where}: "${op.id}" does not exist yet, so the operation needs a \`kind\` (${KINDS.join(", ")}).`);
      if (op.kind !== undefined && !KINDS.includes(op.kind as Kind)) return bad(`${where}: unknown kind "${String(op.kind)}" (use ${KINDS.join(", ")}).`);
      if (existing && op.kind !== undefined && op.kind !== existing.kind) bad(`${where}: "${op.id}" is a ${existing.kind}; a kind cannot change.`);
      if (!existing && ids.has(op.id) && ids.get(op.id) !== kind) bad(`${where}: "${op.id}" was a ${ids.get(op.id)} before; use a new id for a ${kind}.`);
      if (!kind) return;

      const allowed = PROPS[kind];
      for (const key of Object.keys(op)) {
        if (key === "id" || key === "kind" || key === "gone") continue;
        if (!allowed.includes(key)) bad(`${where}: a ${kind} has no \`${key}\` (it has ${allowed.join(", ")}).`);
      }
      if (op.gone !== undefined && op.gone !== false) bad(`${where}: \`gone\` can only be true.`);
      if (op.tone !== undefined && !TONES.includes(op.tone as never)) bad(`${where}: tone "${String(op.tone)}" is not one of ${TONES.join(", ")}.`);

      const next = applyOp(scene, op as Op);
      const node = next.nodes.find((n) => n.id === op.id);
      if (!node) return;
      if (!existing) ids.set(op.id, kind);
      scene = next;
      checkNode(node, where, scene, bad);
    });

    // a box that was removed takes its pointers and bands with it, which is almost never what the author meant
    const live = new Set(scene.nodes.map((n) => n.id));
    for (const n of scene.nodes) for (const r of refsOf(n)) if (!live.has(r)) bad(`${at}: "${n.id}" points at "${r}", which does not exist.`);

    const boxes = scene.nodes.filter((n) => n.kind === "box").length;
    if (boxes > LIMITS.boxes[1]) bad(`${at}: at most ${LIMITS.boxes[1]} boxes fit on the stage.`);
    if (scene.nodes.length > LIMITS.nodes) bad(`${at}: the scene has more than ${LIMITS.nodes} nodes.`);
    const texts = scene.nodes.filter((n) => n.kind === "text").length;
    const chips = scene.nodes.filter((n) => n.kind === "chip").length;
    if (texts > LIMITS.sceneTexts) bad(`${at}: at most ${LIMITS.sceneTexts} lines of text fit on the screen at once (remove one with gone: true).`);
    if (chips > LIMITS.sceneChips) bad(`${at}: at most ${LIMITS.sceneChips} chips fit on the screen at once.`);
    checkStyle(scene, at, bad);
    checkDiagram(scene, before, at, bad);
    checkCanvas(scene, at, bad);
    if (boxes >= LIMITS.boxes[0] || componentsOf(scene).length >= 2 || nodesOf(scene).length + cellsOf(scene).length + shapesOf(scene).length >= 2) drawn = true;
  });

  if (errors.length === 0 && !drawn) bad(`A lesson needs a picture: at least ${LIMITS.boxes[0]} boxes, 2 components, or 2 nodes, cells or shapes on the canvas.`);

  return errors.length ? { ok: false, errors } : { ok: true, lesson: input as unknown as Lesson };
}

/** The checks that depend on a node's kind: required props at creation, value types and lengths, references. */
function checkNode(n: Scene["nodes"][number], where: string, scene: Scene, bad: (m: string) => unknown) {
  const need = (cond: boolean, msg: string) => (cond ? undefined : bad(`${where}: ${msg}`));
  const boxIds = new Set(scene.nodes.filter((x) => x.kind === "box").map((x) => x.id));
  const anchorIds = new Set(scene.nodes.filter((x) => x.kind === "box" || x.kind === "node" || x.kind === "cell").map((x) => x.id));
  const nodeIds = new Set(nodesOf(scene).map((x) => x.id));
  const partIds = new Set(componentsOf(scene).map((x) => x.id));
  const half = (v: unknown, max: number) => typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= max && (v * 2) % 1 === 0;
  const num = (v: unknown) => typeof v === "number" && Number.isFinite(v) && v >= 0;
  const pct = (v: unknown) => typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 100;
  const whole = (v: unknown, below: number) => typeof v === "number" && Number.isInteger(v) && v >= 0 && v < below;
  const short = (v: unknown, max: number) => v === undefined || (typeof v === "string" && v.length <= max);
  const L = LIMITS.canvas;
  switch (n.kind) {
    case "box":
      need(num(n.value), `box "${n.id}" needs \`value\`, a number from 0 up.`);
      need(n.label === undefined || (typeof n.label === "string" && n.label.length <= 12), `box "${n.id}": \`label\` is text of at most 12 characters.`);
      need(n.caption === undefined || (typeof n.caption === "string" && n.caption.length <= 12), `box "${n.id}": \`caption\` is text of at most 12 characters.`);
      break;
    case "pointer":
      need(typeof n.at === "string" && anchorIds.has(n.at), `pointer "${n.id}" needs \`at\`, the id of a box, node or cell that exists.`);
      need(isText(n.label, 6), `pointer "${n.id}" needs a short \`label\` (at most 6 characters).`);
      break;
    case "band":
      need(typeof n.from === "string" && boxIds.has(n.from), `band "${n.id}" needs \`from\`, the id of a box that exists.`);
      need(typeof n.to === "string" && boxIds.has(n.to), `band "${n.id}" needs \`to\`, the id of a box that exists.`);
      need(n.from !== n.to, `band "${n.id}" must run between two different boxes.`);
      need(num(n.level), `band "${n.id}" needs \`level\`, a number from 0 up.`);
      need(n.label === undefined || (typeof n.label === "string" && n.label.length <= 24), `band "${n.id}": \`label\` is text of at most 24 characters.`);
      break;
    case "text":
      need(isText(n.text, 160), `text "${n.id}" needs \`text\`, at most 160 characters.`);
      need(typeof n.text !== "string" || (n.text.match(/`/g)?.length ?? 0) % 2 === 0, `text "${n.id}": backticks must come in pairs.`);
      break;
    case "component":
      need(isText(n.label, 16), `component "${n.id}" needs a \`label\` of at most 16 characters.`);
      need(ICONS.includes(n.icon as never), `component "${n.id}" needs an \`icon\`, one of ${ICONS.join(", ")}.`);
      need(half(n.col, LIMITS.grid.cols - 1), `component "${n.id}" needs \`col\`, 0 to ${LIMITS.grid.cols - 1} (halves allowed).`);
      need(half(n.row, LIMITS.grid.rows - 1), `component "${n.id}" needs \`row\`, 0 to ${LIMITS.grid.rows - 1} (halves allowed).`);
      need(n.sub === undefined || (typeof n.sub === "string" && n.sub.length <= 18), `component "${n.id}": \`sub\` is text of at most 18 characters (a product name, for example).`);
      need(n.count === undefined || (Number.isInteger(n.count) && n.count >= 1 && n.count <= 4), `component "${n.id}": \`count\` is a whole number from 1 to 4 (replicas).`);
      break;
    case "link":
      need(typeof n.from === "string" && partIds.has(n.from), `link "${n.id}" needs \`from\`, the id of a component that exists.`);
      need(typeof n.to === "string" && partIds.has(n.to), `link "${n.id}" needs \`to\`, the id of a component that exists.`);
      need(n.from !== n.to, `link "${n.id}" must join two different components.`);
      need(n.label === undefined || (typeof n.label === "string" && n.label.length <= 16), `link "${n.id}": \`label\` is text of at most 16 characters.`);
      need(n.dashed === undefined || typeof n.dashed === "boolean", `link "${n.id}": \`dashed\` is true or false.`);
      need(n.arrows === undefined || n.arrows === "to" || n.arrows === "both" || n.arrows === "none", `link "${n.id}": \`arrows\` is "to", "both" or "none".`);
      break;
    case "packet":
      need(typeof n.at === "string" && partIds.has(n.at), `packet "${n.id}" needs \`at\`, the id of a component that exists.`);
      need(isText(n.label, 14), `packet "${n.id}" needs a short \`label\` (at most 14 characters), for example the request it stands for.`);
      break;
    case "chip":
      need(isText(n.label, 12), `chip "${n.id}" needs a \`label\` of at most 12 characters.`);
      need(typeof n.value === "string" && n.value.length <= 12, `chip "${n.id}" needs a \`value\` (text or a number) of at most 12 characters.`);
      break;
    case "node":
      need(isText(n.label, L.nodeLabel), `node "${n.id}" needs a \`label\` of at most ${L.nodeLabel} characters (a name or a value, shown inside it).`);
      need(pct(n.x), `node "${n.id}" needs \`x\`, a number from 0 to 100 (percent of the canvas width, 0 is the left edge).`);
      need(pct(n.y), `node "${n.id}" needs \`y\`, a number from 0 to 100 (percent of the canvas height, 0 is the top).`);
      need(n.shape === undefined || NODE_SHAPES.includes(n.shape as never), `node "${n.id}": \`shape\` is one of ${NODE_SHAPES.join(", ")}.`);
      need(short(n.sub, L.nodeSub), `node "${n.id}": \`sub\` is text of at most ${L.nodeSub} characters (shown under the node).`);
      break;
    case "edge":
      need(typeof n.from === "string" && nodeIds.has(n.from), `edge "${n.id}" needs \`from\`, the id of a node that exists.`);
      need(typeof n.to === "string" && nodeIds.has(n.to), `edge "${n.id}" needs \`to\`, the id of a node that exists.`);
      need(n.from !== n.to, `edge "${n.id}" must join two different nodes.`);
      need(short(n.label, L.edgeLabel), `edge "${n.id}": \`label\` is text of at most ${L.edgeLabel} characters (a weight, for example).`);
      need(n.arrows === undefined || n.arrows === "to" || n.arrows === "both" || n.arrows === "none", `edge "${n.id}": \`arrows\` is "to", "both" or "none".`);
      need(n.dashed === undefined || typeof n.dashed === "boolean", `edge "${n.id}": \`dashed\` is true or false.`);
      break;
    case "cell":
      need(typeof n.text === "string" && n.text.length <= L.cellText, `cell "${n.id}" needs \`text\` (text or a number, "" for an empty cell) of at most ${L.cellText} characters.`);
      need(whole(n.row, L.rows), `cell "${n.id}" needs \`row\`, a whole number from 0 to ${L.rows - 1}.`);
      need(whole(n.col, L.cols), `cell "${n.id}" needs \`col\`, a whole number from 0 to ${L.cols - 1}.`);
      break;
    case "shape": {
      need(SHAPES.includes(n.shape as never), `shape "${n.id}" needs \`shape\`, one of ${SHAPES.join(", ")}.`);
      need(pct(n.x), `shape "${n.id}" needs \`x\`, a number from 0 to 100.`);
      need(pct(n.y), `shape "${n.id}" needs \`y\`, a number from 0 to 100.`);
      need(short(n.text, L.shapeText), `shape "${n.id}": \`text\` is at most ${L.shapeText} characters.`);
      need(n.dashed === undefined || typeof n.dashed === "boolean", `shape "${n.id}": \`dashed\` is true or false.`);
      if (n.shape === "rect" || n.shape === "ellipse") {
        need(typeof n.w === "number" && n.w > 0 && n.w <= 100 && typeof n.h === "number" && n.h > 0 && n.h <= 100, `${n.shape} "${n.id}" needs \`w\` and \`h\`, its size in percent of the canvas (above 0, up to 100).`);
      } else if (n.shape === "line" || n.shape === "arrow") {
        need(pct(n.x2) && pct(n.y2), `${n.shape} "${n.id}" needs \`x2\` and \`y2\` (0 to 100), where it ends.`);
        need(!(n.x2 === n.x && n.y2 === n.y), `${n.shape} "${n.id}" starts and ends at the same point.`);
      } else if (n.shape === "label") {
        need(isText(n.text, L.shapeText), `label "${n.id}" needs \`text\` of at most ${L.shapeText} characters.`);
      }
      break;
    }
  }
}

/** A scene is boxes, or components, or a canvas drawing: never a mix, because they use the same room. */
function checkStyle(scene: Scene, at: string, bad: (m: string) => unknown) {
  const boxes = scene.nodes.some((n) => n.kind === "box");
  const parts = scene.nodes.some((n) => n.kind === "component" || n.kind === "link" || n.kind === "packet");
  const canvas = scene.nodes.some((n) => n.kind === "node" || n.kind === "edge" || n.kind === "cell" || n.kind === "shape");
  if ([boxes, parts, canvas].filter(Boolean).length > 1) {
    const used = [boxes && "boxes", parts && "components", canvas && "canvas drawing (nodes, edges, cells, shapes)"].filter(Boolean).join(" and ");
    bad(`${at}: a scene shows either boxes or components or a canvas drawing, not a mix (this one has ${used}). Remove what leaves with gone: true before drawing the next picture.`);
  }
}

/** What only matters on a canvas: nothing overlapping, no line through a node, and what fits. */
function checkCanvas(scene: Scene, at: string, bad: (m: string) => unknown) {
  const nodes = nodesOf(scene);
  const edges = edgesOf(scene);
  const cells = cellsOf(scene);
  const shapes = shapesOf(scene);
  const L = LIMITS.canvas;
  if (nodes.length > L.nodes) bad(`${at}: at most ${L.nodes} nodes fit on the canvas.`);
  if (edges.length > L.edges) bad(`${at}: at most ${L.edges} edges fit on the canvas.`);
  if (cells.length > L.cells) bad(`${at}: at most ${L.cells} cells fit on the canvas.`);
  if (shapes.length > L.shapes) bad(`${at}: at most ${L.shapes} shapes fit on the canvas.`);
  if (nodes.length > 0 && cells.length > 0) bad(`${at}: a scene shows a graph of nodes or a table of cells, not both. For an array next to a tree, draw the array as nodes with shape "square".`);

  const min = 2 * CANVAS.nodeR + CANVAS.nodeGap;
  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      const a = centreOfNode(nodes[i]);
      const b = centreOfNode(nodes[j]);
      if (Math.hypot(a.x - b.x, a.y - b.y) < min) {
        bad(`${at}: nodes "${nodes[i].id}" and "${nodes[j].id}" overlap. Keep node centres at least ${Math.round(min)} pixels apart: about ${Math.ceil((min / (CANVAS.width - 2 * CANVAS.inset)) * 100)} percent in x, or ${Math.ceil((min / (CANVAS.height - 2 * CANVAS.inset)) * 100)} percent in y.`);
      }
    }
  }
  const seen = new Set<string>();
  for (const e of edges) {
    const a = nodes.find((n) => n.id === e.from);
    const b = nodes.find((n) => n.id === e.to);
    const key = [e.from, e.to].sort().join(">");
    if (seen.has(key)) bad(`${at}: edge "${e.id}" repeats a connection between "${e.from}" and "${e.to}" that another edge already draws.`);
    seen.add(key);
    if (!a || !b) continue;
    const pa = centreOfNode(a);
    const pb = centreOfNode(b);
    for (const n of nodes) {
      if (n === a || n === b) continue;
      const { dist, t } = nearOnSegment(centreOfNode(n), pa, pb);
      if (t > 0 && t < 1 && dist < nodeRadius(n.shape) + 10) bad(`${at}: edge "${e.id}" from "${e.from}" to "${e.to}" passes through node "${n.id}". Move "${n.id}" away from the line, or move the nodes.`);
    }
  }
  const spots = new Set<string>();
  for (const c of cells) {
    const key = `${c.row},${c.col}`;
    if (spots.has(key)) bad(`${at}: two cells are at row ${c.row}, column ${c.col}. Give each cell its own place.`);
    spots.add(key);
  }
}

/** What only matters on a system diagram: one picture style per scene, nothing overlapping, packets that can get where they go. */
function checkDiagram(scene: Scene, before: Scene, at: string, bad: (m: string) => unknown) {
  const parts = componentsOf(scene);
  const links = linksOf(scene);
  const packets = packetsOf(scene);
  if (parts.length === 0) return;
  if (parts.length > LIMITS.components) bad(`${at}: at most ${LIMITS.components} components fit on the diagram.`);
  if (links.length > LIMITS.links) bad(`${at}: at most ${LIMITS.links} links fit on the diagram.`);
  if (packets.length > LIMITS.packets) bad(`${at}: at most ${LIMITS.packets} packets fit on the diagram at once.`);
  for (let i = 0; i < parts.length; i++)
    for (let j = i + 1; j < parts.length; j++) {
      const a = parts[i];
      const b = parts[j];
      if (Math.abs(a.col - b.col) < 1 && Math.abs(a.row - b.row) < 1) bad(`${at}: "${a.id}" and "${b.id}" overlap. Components need at least one column or one row between their positions.`);
    }
  const seen = new Set<string>();
  for (const l of links) {
    const a = parts.find((c) => c.id === l.from);
    const b = parts.find((c) => c.id === l.to);
    if (a && b && linkLength(centreOf(a.col, a.row), centreOf(b.col, b.row)) < GRID.minLink) {
      bad(`${at}: "${a.id}" and "${b.id}" are linked but too close for the arrow to show. Put them 1.5 columns apart in a row, or 1.5 rows apart in a column.`);
    }
    const key = [l.from, l.to].sort().join(">");
    if (seen.has(key)) bad(`${at}: link "${l.id}" repeats a connection between "${l.from}" and "${l.to}" that another link already draws.`);
    seen.add(key);
  }
  const was = new Map(packetsOf(before).map((p) => [p.id, p.at]));
  for (const p of packets) {
    const from = was.get(p.id);
    if (from !== undefined && from !== p.at && parts.some((c) => c.id === from) && route(links, from, p.at) === null) {
      bad(`${at}: packet "${p.id}" moves from "${from}" to "${p.at}", but no chain of links joins them. Add a link, or move it to a component that is linked.`);
    }
  }
}
