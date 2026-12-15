// What I made in a round, read back out of the saved workspace: the question, the code, the design notes with their
// diagram, and the whiteboard. The Notebook note and the report page both show this, so it is read in one place.
// Pure and client-safe (no file access).

import { diagramOf } from "./interviewSketch";
import type { Round, RoundType, WorkspaceKind } from "./interviewTypes";

/** A whiteboard bigger than this stays out of the Notebook (a note is meant to be read); it is still on the report page. */
export const SCENE_NOTE_MAX = 300_000;

type RoundLike = Pick<Round, "i" | "type" | "workspace"> & { topic: { title: string | null }; brief?: string };

export type RoundWork = {
  i: number;
  type: RoundType;
  kind: WorkspaceKind;
  /** The question: the problem title for DSA, the prepared question for a design round. Null for the closing talk. */
  title: string | null;
  /** The scenario the interviewer was given to say in their own words (design rounds). Null when none was prepared. */
  scenario: string | null;
  language: string | null;
  /** DSA: the code as it was left. */
  code: string;
  /** LLD: the whole Markdown sketch. HLD: the notes box. */
  notes: string;
  /** LLD: the Mermaid source found in the sketch. */
  diagram: string | null;
  /** HLD: the board as `{"elements":[…]}`, or null when nothing is drawn. */
  scene: string | null;
  /** HLD: how many shapes, arrows and texts are on the board. */
  shapes: number;
  /** Nothing was written, drawn or coded. */
  empty: boolean;
};

const SCENARIO = /Prepared scenario \(say it in your own words\): ([\s\S]*?)(?:\nTopics from the candidate's own study list|\nWhat a good answer shows:|$)/;

/** The scenario line of a design round's hidden brief. Null when the brief has none (no question was prepared, or an old loop). */
export function scenarioOf(brief: string | undefined | null): string | null {
  const m = SCENARIO.exec(brief ?? "");
  const text = m?.[1]?.trim();
  return text ? text : null;
}

/** The elements of a saved board that are not deleted, as the saved JSON. Null when the board is empty or unreadable. */
export function sceneOf(json: string): { scene: string; shapes: number } | null {
  try {
    const parsed = JSON.parse(json) as unknown;
    const list = Array.isArray(parsed) ? parsed : (parsed as { elements?: unknown } | null)?.elements;
    if (!Array.isArray(list)) return null;
    const elements = list.filter((e) => e && typeof e === "object" && !(e as { isDeleted?: boolean }).isDeleted);
    return elements.length ? { scene: JSON.stringify({ elements }), shapes: elements.length } : null;
  } catch {
    return null;
  }
}

export function roundWork(r: RoundLike): RoundWork {
  const ws = r.workspace;
  const design = r.type === "lld" || r.type === "hld";
  const base = { i: r.i, type: r.type, kind: ws.kind, title: r.topic.title?.trim() || null, scenario: design ? scenarioOf(r.brief) : null, language: null as string | null, code: "", notes: "", diagram: null as string | null, scene: null as string | null, shapes: 0 };
  let work: typeof base;
  if (ws.kind === "code") work = { ...base, language: ws.language, code: ws.content };
  else if (ws.kind === "text") work = { ...base, notes: ws.content, diagram: diagramOf(ws.content) };
  else if (ws.kind === "canvas") {
    const board = sceneOf(ws.content);
    work = { ...base, notes: ws.text ?? "", scene: board?.scene ?? null, shapes: board?.shapes ?? 0 };
  } else work = base;
  return { ...work, empty: !work.code.trim() && !work.notes.trim() && !work.scene };
}

/** What a round's work is, in a few words: "code in java", "notes and a whiteboard of 12 shapes", "nothing was written". Null for the closing talk. */
export function workSummary(w: RoundWork): string | null {
  if (w.kind === "none") return null;
  if (w.empty) return "nothing was written";
  if (w.kind === "code") return `code${w.language ? ` in ${w.language}` : ""}`;
  if (w.kind === "text") return w.diagram ? "design notes and a class diagram" : "design notes";
  return [w.notes.trim() ? "notes" : "", w.scene ? `a whiteboard of ${w.shapes} ${w.shapes === 1 ? "shape" : "shapes"}` : ""].filter(Boolean).join(" and ");
}
