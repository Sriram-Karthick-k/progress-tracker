// Server-only: the notes of a video lesson. They are a markdown file next to the lesson, content/lessons/<folder>/<id>.md: the README
// the lesson page shows under the video (drawn like a Notebook note, with diagrams). The lesson's own .json is never touched, so a
// lesson with no notes yet is simply a lesson without that file. Moving a lesson between folders means moving both files.

import fs from "node:fs";
import path from "node:path";
import { parseFolder } from "./lessonPath";
import { LESSONS_DIR, getLesson, type LessonEntry } from "./lessons";

/** Notes shorter than this are not notes, longer than this are not meant to be read. */
export const NOTES_MIN_CHARS = 1500;
export const NOTES_MAX_CHARS = 90_000;

export const notesFileOf = (root: string, e: Pick<LessonEntry, "slug" | "folder">) => path.join(root, ...(parseFolder(e.folder) ?? []), `${e.slug}.md`);

/** The notes of a lesson, or null when it has none (or no such lesson). */
export function readNotes(slug: string, root = LESSONS_DIR): string | null {
  const entry = getLesson(slug, root);
  if (!entry) return null;
  try {
    const text = fs.readFileSync(notesFileOf(root, entry), "utf8");
    return text.trim() ? text : null;
  } catch {
    return null;
  }
}

/** Writes the notes next to the lesson (to a temporary file first, so a page never reads half of them). */
export function saveNotes(slug: string, markdown: string, root = LESSONS_DIR): { ok: true } | { ok: false; error: string } {
  const entry = getLesson(slug, root);
  if (!entry) return { ok: false, error: "There is no such video." };
  if (markdown.length > NOTES_MAX_CHARS) return { ok: false, error: "The notes are too long." };
  const file = notesFileOf(root, entry);
  const tmp = file + ".tmp";
  try {
    fs.writeFileSync(tmp, markdown.endsWith("\n") ? markdown : markdown + "\n", "utf8");
    fs.renameSync(tmp, file);
  } catch (e) {
    fs.rmSync(tmp, { force: true });
    return { ok: false, error: `The notes could not be saved: ${(e as Error).message}` };
  }
  return { ok: true };
}

/** Removes a lesson's notes file, if it has one. */
export function removeNotes(entry: Pick<LessonEntry, "slug" | "folder">, root = LESSONS_DIR) {
  fs.rmSync(notesFileOf(root, entry), { force: true });
}
