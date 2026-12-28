// Server-only: deleting a video (a lesson and its saved voice-over) or a whole folder of them. Only what this app made is
// removed: lesson .json files with their notes (<id>.md), the folders left empty, and data/lessons/<id>. A folder with anything else in it is refused, so
// a note or a file somebody put there is never swept away with it.

import fs from "node:fs";
import path from "node:path";
import { FOLDER_NAME, parseFolder } from "./lessonPath";
import { removeMedia } from "./lessonMedia";
import { LESSONS_DIR, getLesson, matchFolder, readTree, type LessonEntry } from "./lessons";
import { LIMITS } from "./lesson/types";
import { removeNotes } from "./lessonNotes";

type Done<T> = ({ ok: true } & T) | { ok: false; error: string };
/** `remove` also stops a voice-over that is still being made, so deleting never has to wait for it. */
export type MediaOps = { remove: (slug: string) => { ok: true } | { ok: false; error: string } };
const realMedia: MediaOps = { remove: removeMedia };

const fileOf = (root: string, e: Pick<LessonEntry, "slug" | "folder">) => path.join(root, ...(parseFolder(e.folder) ?? []), `${e.slug}.json`);

/** Deletes one lesson and its saved voice-over (unless another lesson still has the same id, which then keeps its voice-over). */
export function deleteLesson(slug: string, root = LESSONS_DIR, media: MediaOps = realMedia): Done<{ slug: string; folder: string }> {
  const entry = getLesson(slug, root);
  if (!entry) return { ok: false, error: "There is no such video." };
  const sameId = readTree(root).lessons.some((l) => l.slug === slug && l.folder !== entry.folder);
  try {
    fs.rmSync(fileOf(root, entry), { force: true });
    removeNotes(entry, root);
  } catch (e) {
    return { ok: false, error: `The video could not be deleted: ${(e as Error).message}` };
  }
  if (!sameId) {
    const m = media.remove(slug);
    if (!m.ok) return m;
  }
  return { ok: true, slug, folder: entry.folder };
}

/** A lesson's .json, or the .md notes next to a .json of the same name. */
function isLessonFile(dir: string, name: string): boolean {
  const slug = name.replace(/\.(json|md)$/, "");
  if (!LIMITS.slugPattern.test(slug)) return false;
  if (name.endsWith(".json")) return true;
  return name.endsWith(".md") && fs.existsSync(path.join(dir, `${slug}.json`));
}

/** What is in a folder that is not a lesson, or null when it holds only lessons and folders. */
function foreignThing(root: string, names: string[]): string | null {
  const dir = path.join(root, ...names);
  for (const it of fs.readdirSync(dir, { withFileTypes: true })) {
    if (it.isDirectory()) {
      if (!FOLDER_NAME.test(it.name)) return it.name;
      const inner = foreignThing(root, [...names, it.name]);
      if (inner) return inner;
    } else if (!isLessonFile(dir, it.name)) return it.name;
  }
  return null;
}

/** Deletes a folder, every video in it (with their voice-overs) and the folders inside. */
export function deleteFolder(folder: string, root = LESSONS_DIR, media: MediaOps = realMedia): Done<{ path: string; lessons: number }> {
  const tree = readTree(root);
  const where = matchFolder(tree, folder);
  if (!where) return { ok: false, error: "That folder does not exist." };
  const names = parseFolder(where)!;
  const foreign = foreignThing(root, names);
  if (foreign) return { ok: false, error: `The folder has "${foreign}", which is not a lesson, so it was not deleted. Remove it yourself first.` };

  const inside = tree.lessons.filter((l) => l.folder === where || l.folder.startsWith(`${where}/`));
  const keep = new Set(tree.lessons.filter((l) => !inside.includes(l)).map((l) => l.slug)); // ids that another folder's lesson also uses
  try {
    for (const l of inside) {
      fs.rmSync(fileOf(root, l), { force: true });
      removeNotes(l, root);
    }
    // the folders are empty now: deepest first, and never recursively
    const dirs = tree.folders.filter((f) => f === where || f.startsWith(`${where}/`)).sort((a, b) => b.split("/").length - a.split("/").length);
    for (const d of dirs) fs.rmdirSync(path.join(root, ...(parseFolder(d) ?? [])));
  } catch (e) {
    return { ok: false, error: `The folder could not be deleted: ${(e as Error).message}` };
  }
  for (const l of inside) if (!keep.has(l.slug)) media.remove(l.slug);
  return { ok: true, path: where, lessons: inside.length };
}
