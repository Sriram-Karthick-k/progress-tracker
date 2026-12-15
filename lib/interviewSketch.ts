// The design round's sketch is plain text (Markdown) that may hold a Mermaid diagram. This finds the diagram so the page
// can draw it; the interviewer reads the text as written. Pure and client-safe.

const KINDS = /^(classDiagram|sequenceDiagram|erDiagram|flowchart|graph|stateDiagram|stateDiagram-v2)\b/;

/** The first fenced mermaid block, or the whole text when it is nothing but a diagram. null when there is none. */
export function diagramOf(text: string): string | null {
  const fenced = /```mermaid[^\n]*\n([\s\S]*?)(?:```|$)/i.exec(text);
  if (fenced) {
    const code = fenced[1].trim();
    return code ? code : null;
  }
  const bare = text.trim();
  return KINDS.test(bare) ? bare : null;
}

/** What a new class sketch starts with, to show the shape of it. The class names are placeholders. */
export const SKETCH_STARTER = [
  "Requirements",
  "- ",
  "",
  "Classes and how they relate",
  "```mermaid",
  "classDiagram",
  "  class Example {",
  "    +method()",
  "  }",
  "  Example --> Other",
  "```",
  "",
].join("\n");
