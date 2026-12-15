// What the interviewer and the rubric see of my workspace, as text. Code and design notes are sent as they are; a
// whiteboard is an Excalidraw scene (JSON), which Claude cannot look at, so it is described in words: the boxes, the
// arrows between them, and any loose text. Pure and client-safe.

import type { Workspace } from "./interviewTypes";

/** The part of an Excalidraw element that matters here. */
export type SceneElement = {
  id: string;
  type: string;
  text?: string;
  containerId?: string | null;
  isDeleted?: boolean;
  startBinding?: { elementId: string } | null;
  endBinding?: { elementId: string } | null;
};

const EMPTY = "The board is empty.";
const LABEL_MAX = 40;
const SHOW_MAX = 40;
const NOT_SHAPES = new Set(["text", "arrow", "line", "freedraw"]);

const cut = (s: string) => {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length > LABEL_MAX ? `${t.slice(0, LABEL_MAX - 1).trimEnd()}…` : t;
};

function elementsOf(json: string): SceneElement[] {
  if (!json.trim()) return [];
  try {
    const raw: unknown = JSON.parse(json);
    const list = typeof raw === "object" && raw !== null ? (raw as { elements?: unknown }).elements : undefined;
    if (!Array.isArray(list)) return [];
    return list.filter((e): e is SceneElement => typeof e === "object" && e !== null && typeof (e as SceneElement).id === "string" && typeof (e as SceneElement).type === "string" && !(e as SceneElement).isDeleted);
  } catch {
    return [];
  }
}

const more = (shown: string[], total: number) => (total > shown.length ? `${shown.join("; ")}; …and ${total - shown.length} more` : shown.join("; "));

/** The scene as a few lines of text. "The board is empty." when there is nothing on it. */
export function sceneSummary(json: string): string {
  const els = elementsOf(json);
  if (!els.length) return EMPTY;

  const labelOf = new Map<string, string>();
  for (const e of els) if (e.type === "text" && e.containerId && e.text) labelOf.set(e.containerId, `${labelOf.get(e.containerId) ?? ""} ${e.text}`.trim());
  const shapes = els.filter((e) => !NOT_SHAPES.has(e.type));
  const arrows = els.filter((e) => e.type === "arrow");
  const loose = els.filter((e) => e.type === "text" && !e.containerId && e.text?.trim()).map((e) => `"${cut(e.text!)}"`);
  const named = shapes.filter((s) => labelOf.has(s.id));
  const unlabelled = shapes.length - named.length;

  const connections: string[] = [];
  let unconnected = 0;
  for (const a of arrows) {
    const from = a.startBinding?.elementId;
    const to = a.endBinding?.elementId;
    if (!from || !to) {
      unconnected++;
      continue;
    }
    const name = (id: string) => (labelOf.has(id) ? cut(labelOf.get(id)!) : "(unlabelled box)");
    const label = labelOf.get(a.id);
    connections.push(`${name(from)} → ${name(to)}${label ? ` (${cut(label)})` : ""}`);
  }

  const lines = [`Diagram: ${shapes.length} ${shapes.length === 1 ? "box" : "boxes"}, ${arrows.length} ${arrows.length === 1 ? "arrow" : "arrows"}.`];
  if (named.length || unlabelled) {
    const shown = named.slice(0, SHOW_MAX).map((s) => cut(labelOf.get(s.id)!));
    lines.push(`Boxes: ${[more(shown, named.length), unlabelled ? `${unlabelled} unlabelled` : ""].filter(Boolean).join("; ")}`);
  }
  if (connections.length) lines.push(`Connections: ${more(connections.slice(0, SHOW_MAX), connections.length)}`);
  if (unconnected) lines.push(`${unconnected} ${unconnected === 1 ? "arrow" : "arrows"} not connected to two boxes.`);
  if (loose.length) lines.push(`Loose text on the board: ${more(loose.slice(0, SHOW_MAX), loose.length)}`);
  return lines.join("\n");
}

/** What the interviewer is shown for a workspace. Empty when there is nothing to show. */
export function workspaceView(ws: Pick<Workspace, "kind" | "content" | "text">): string {
  if (ws.kind === "none") return "";
  if (ws.kind !== "canvas") return ws.content;
  const notes = (ws.text ?? "").trim();
  const board = sceneSummary(ws.content);
  const parts = [notes ? `Notes:\n${notes}` : "", board === EMPTY ? "" : `Diagram:\n${board}`].filter(Boolean);
  return parts.join("\n\n");
}
