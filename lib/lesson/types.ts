// The animated lesson format. A lesson is DATA, never code: a list of steps, each with one line to say aloud and a few
// operations on a small scene. The player (components/lesson) turns it into moving pictures with a voice-over.
//
// The scene is a set of nodes keyed by id. A step's operations upsert them: an id that does not exist yet is created
// (and needs a `kind`), one that exists is changed (only the props given), `gone: true` removes it. The scene at step N is
// all operations of steps 0..N applied in order, so any step can be shown on its own (seek, replay) and the player animates
// whatever differs between two steps. The authoring rules are in content/lessons/AUTHORING.md.

export const TONES = ["neutral", "accent", "good", "warn", "bad", "dim"] as const;
export type Tone = (typeof TONES)[number];

export const KINDS = ["box", "pointer", "band", "text", "chip", "component", "link", "packet", "node", "edge", "cell", "shape"] as const;
export type Kind = (typeof KINDS)[number];

/** A column of the row: its height is `value`. Boxes sit left to right in the order they were created. */
export type BoxNode = { kind: "box"; value: number; label?: string; caption?: string; tone?: Tone };
/** An arrow under a box, a node or a cell, with a short name. It slides to another one when `at` changes. */
export type PointerNode = { kind: "pointer"; at: string; label: string; tone?: Tone };
/** A tinted region from the middle of one box to the middle of another, as high as `level` (in the boxes' own units). */
export type BandNode = { kind: "band"; from: string; to: string; level: number; label?: string; tone?: Tone };
/** A line of text under the picture. `code` between backticks is shown as a formula. */
export type TextNode = { kind: "text"; text: string; tone?: Tone };
/** A small name and value pair in the row of chips under the picture (a variable of the algorithm). */
export type ChipNode = { kind: "chip"; label: string; value: string; tone?: Tone };

/** The picture a component shows: what kind of part of a system it is. */
export const ICONS = [
  "client", "user", "server", "database", "cache", "queue", "balancer", "cdn", "storage", "worker", "gateway", "search", "notify", "dns",
  "mobile", "browser", "api", "auth", "lock", "key", "cloud", "monitor", "file", "stream", "mail", "payment", "analytics", "scheduler",
  "container", "service", "function", "ai", "bot", "class", "package",
] as const;
export type Icon = (typeof ICONS)[number];

/** A part of a system (client, server, database, cache, queue…) on a grid: `col` 0 to 6 and `row` 0 to 3, halves allowed. `count` above 1 draws replicas. */
export type ComponentNode = { kind: "component"; label: string; icon: Icon; col: number; row: number; sub?: string; count?: number; tone?: Tone };
/** A line between two components, with an arrow. `dashed` is for asynchronous traffic. */
export type LinkNode = { kind: "link"; from: string; to: string; label?: string; dashed?: boolean; arrows?: "to" | "both" | "none"; tone?: Tone };
/** A request, response or message that sits on a component. Change `at` and it travels there along the links. */
export type PacketNode = { kind: "packet"; at: string; label: string; tone?: Tone };

// ---- the canvas: graphs, trees, linked lists, tables, and anything else drawn by hand ------------------------------------------

export const NODE_SHAPES = ["circle", "square", "diamond"] as const;
export type NodeShape = (typeof NODE_SHAPES)[number];
export const SHAPES = ["rect", "ellipse", "line", "arrow", "label"] as const;
export type ShapeName = (typeof SHAPES)[number];

/** A vertex: of a graph, a tree, a linked list, a state machine. `x` and `y` are percentages of the canvas (0 to 100). */
export type GraphNode = { kind: "node"; label: string; x: number; y: number; shape?: NodeShape; sub?: string; tone?: Tone };
/** A line between two nodes. `label` is for a weight or a condition; `arrows` defaults to none (an undirected edge). */
export type EdgeNode = { kind: "edge"; from: string; to: string; label?: string; arrows?: "to" | "both" | "none"; dashed?: boolean; tone?: Tone };
/** One cell of a table or matrix, at `row`, `col` (from 0). The table is sized to fit all its cells. */
export type CellNode = { kind: "cell"; text: string; row: number; col: number; tone?: Tone };
/** A free drawing: a box or oval (`x`, `y` its middle, `w`, `h` its size), a line or arrow (`x`, `y` to `x2`, `y2`) or a label. */
export type ShapeNode = { kind: "shape"; shape: ShapeName; x: number; y: number; w?: number; h?: number; x2?: number; y2?: number; text?: string; dashed?: boolean; tone?: Tone };

export type SceneNode = ({ id: string } & BoxNode) | ({ id: string } & PointerNode) | ({ id: string } & BandNode) | ({ id: string } & TextNode) | ({ id: string } & ChipNode) | ({ id: string } & ComponentNode) | ({ id: string } & LinkNode) | ({ id: string } & PacketNode) | ({ id: string } & GraphNode) | ({ id: string } & EdgeNode) | ({ id: string } & CellNode) | ({ id: string } & ShapeNode);

/** One operation of a step: `{ id, kind?, ...props }` upserts a node, `{ id, gone: true }` removes it. */
export type Op = { id: string; kind?: Kind; gone?: boolean } & Record<string, unknown>;

export type Step = {
  /** Said aloud and shown as the caption. Words only: the voice cannot read symbols (see AUTHORING.md). */
  say: string;
  ops: Op[];
};

export type Lesson = {
  version: 1;
  id: string;
  title: string;
  summary: string;
  /** Small tags in the header, for example "Two pointers" or "Time O(n)". */
  chips?: string[];
  /** The key points of the lesson as written text, shown under the video (not spoken). */
  recap?: string[];
  steps: Step[];
};

export type Scene = { nodes: SceneNode[] };

export const LIMITS = {
  steps: [3, 40],
  boxes: [2, 24],
  nodes: 160,
  /** What fits on the video at once: the layout has fixed room for these. */
  sceneTexts: 3,
  sceneChips: 8,
  /** A system diagram: the grid the components stand on, and how many things fit. */
  grid: { cols: 7, rows: 4 },
  components: 12,
  links: 20,
  packets: 4,
  /** The canvas: what fits at once. */
  canvas: { nodes: 18, edges: 30, cells: 72, cols: 12, rows: 9, shapes: 14, cellText: 8, nodeLabel: 6, nodeSub: 10, edgeLabel: 10, shapeText: 24 },
  say: 280,
  title: 80,
  summary: 160,
  chips: 6,
  chip: 24,
  recap: [1, 8],
  recapLine: 220,
  idPattern: /^[a-z][a-z0-9-]{0,23}$/,
  slugPattern: /^[a-z0-9]+(-[a-z0-9]+)*$/,
  /** Characters the voice reads badly (or aloud as "equals", "slash"…): write them in words. */
  unspeakable: /[=<>×÷*`/\\{}[\]_|#~^]/,
} as const;

// ---- slides (version 2): every step is a picture the model designs itself ------------------------------------------------------
// A slide is HTML, CSS and inline SVG for a 1280 by 540 stage. The player shows it in a sandboxed frame without scripts and moves
// its CSS animations to the right moment of the voice-over (components/lesson/video/SlideStage.tsx), so seeking still works.
// The authoring rules are in content/lessons/AUTHORING-SLIDES.md.

export type SlideStep = {
  /** Said aloud and shown as the caption, exactly as in a version 1 lesson. */
  say: string;
  /** The picture: HTML, CSS (a `<style>` element) and inline SVG. */
  slide: string;
  /** Phrases of `say`. The slide can start something when each one is spoken: `animation-delay: var(--c0)` for the first. */
  cues?: string[];
};

export type SlideLesson = {
  version: 2;
  id: string;
  title: string;
  summary: string;
  chips?: string[];
  recap?: string[];
  /** CSS shared by every slide of the lesson (classes, keyframes), so a slide only holds what is special about it. */
  style?: string;
  /** SVG `<symbol>`s and gradients shared by every slide, used with `<use href="#id"/>`. */
  defs?: string;
  /** Pictures the lesson drew itself, each a whole `<svg viewBox>`: a slide puts one on the stage with `<asset name="…">`. */
  assets?: Record<string, string>;
  steps: SlideStep[];
};

/** A lesson of either kind. Both have `steps` with a `say`, so the voice-over and the timeline treat them the same. */
export type AnyLesson = Lesson | SlideLesson;
export const isSlides = (l: AnyLesson): l is SlideLesson => l.version === 2;

export const SLIDE = {
  width: 1280,
  /** The stage is the part of the video between the title bar and the captions. */
  top: 66,
  height: 540,
  maxSlide: 22_000,
  maxStyle: 16_000,
  maxDefs: 14_000,
  maxAssets: 14,
  maxAsset: 12_000,
  maxCues: 12,
  maxCue: 48,
  /** A smaller size cannot be read once the video is shown on a phone. */
  minFont: 20,
} as const;
