// Checks Mermaid diagrams the way the page will read them. stdin: a JSON array of diagram sources. stdout: a JSON array with, for each
// one, null when it parses and the parser's message when it does not. Used by lib/lesson/lessonNotesGen.ts.
//
// It is a program of its own because Mermaid's parser only starts when a browser's `window` and `document` exist, and the stand-in for
// them below must never exist inside the app's server (other code asks `typeof window` to know where it runs).

const ALLOWED = new Set(["flowchart-v2", "flowchart", "sequence", "mindmap", "stateDiagram", "er", "classDiagram", "timeline", "quadrantChart"]);

let raw = "";
for await (const chunk of process.stdin) raw += chunk;
const sources = JSON.parse(raw);

globalThis.window = {
  document: { nodeType: 9, implementation: {}, createElement: () => ({}) },
  Element: class {}, DocumentFragment: class {}, HTMLTemplateElement: class {}, Node: class {}, NodeFilter: {}, NamedNodeMap: class {},
  HTMLFormElement: class {}, DOMParser: class {}, trustedTypes: undefined, addEventListener() {}, removeEventListener() {},
};
globalThis.document = globalThis.window.document;
const { default: mermaid } = await import("mermaid");

const results = [];
for (const source of sources) {
  try {
    const { diagramType } = await mermaid.parse(String(source));
    results.push(ALLOWED.has(diagramType) ? null : `The diagram type "${diagramType}" is not one of the allowed types (flowchart, sequenceDiagram, mindmap, stateDiagram-v2, erDiagram, classDiagram, timeline, quadrantChart).`);
  } catch (e) {
    results.push(String(e?.message ?? e).split("\n").slice(0, 4).join("\n").slice(0, 400));
  }
}
process.stdout.write(JSON.stringify(results), () => process.exit(0));
