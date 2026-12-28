// Server-only: reads the animated lessons in content/lessons (folders such as DSA, LLD, HLD hold the .json files) and checks
// each one against the format (lib/lesson/validate.ts). A lesson that fails is still listed, with its problems, so whoever
// wrote it can see what to fix. A lesson's slug is its id, and it is unique across all folders: the voice-over and the page
// address are keyed by it, so moving a file between folders never loses either.

import fs from "node:fs";
import path from "node:path";
import { FOLDER_NAME, MAX_DEPTH, folderNameProblem, folderPath, parseFolder } from "./lessonPath";
import { serializeLesson } from "./lesson/serialize";
import { LIMITS, type AnyLesson as Lesson } from "./lesson/types";
import { validateLesson } from "./lesson/validate";

export const LESSONS_DIR = path.join(process.cwd(), "content", "lessons");

export type LessonEntry = { slug: string; folder: string; lesson: Lesson | null; errors: string[] };
export type LessonTree = { folders: string[]; lessons: LessonEntry[] };
/** What a folder's row shows: its name and how much is in it (the videos of its sub-folders included). */
export type FolderCard = { name: string; path: string; lessons: number; folders: number };

/** Ids the API's own routes use, so a lesson can never shadow them. */
const RESERVED = new Set(["generate", "folders"]);

function load(slug: string, folder: string, file: string): LessonEntry {
  let raw: unknown;
  try {
    raw = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (e) {
    return { slug, folder, lesson: null, errors: [`${slug}.json is not valid JSON: ${(e as Error).message}`] };
  }
  const check = validateLesson(raw);
  if (!check.ok) return { slug, folder, lesson: null, errors: check.errors };
  if (check.lesson.id !== slug) return { slug, folder, lesson: null, errors: [`\`id\` is "${check.lesson.id}" but the file is ${slug}.json: they must match.`] };
  return { slug, folder, lesson: check.lesson, errors: [] };
}

/** Every folder and every lesson under the root, found by walking it. A slug used twice is reported on the second file. */
export function readTree(root = LESSONS_DIR): LessonTree {
  const folders: string[] = [];
  const lessons: LessonEntry[] = [];
  const seen = new Map<string, string>(); // slug -> folder of the first file
  const walk = (names: string[]) => {
    const dir = path.join(root, ...names);
    let items: fs.Dirent[] = [];
    try {
      items = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    items.sort((a, b) => a.name.localeCompare(b.name));
    const folder = folderPath(names);
    for (const it of items) {
      if (it.isDirectory()) {
        if (names.length < MAX_DEPTH && FOLDER_NAME.test(it.name)) {
          folders.push(folderPath([...names, it.name]));
          walk([...names, it.name]);
        }
      } else if (it.isFile() && it.name.endsWith(".json")) {
        const slug = it.name.slice(0, -5);
        if (!LIMITS.slugPattern.test(slug)) continue;
        const entry = load(slug, folder, path.join(dir, it.name));
        const first = seen.get(slug);
        if (first !== undefined) {
          lessons.push({ slug, folder, lesson: null, errors: [`The id "${slug}" is also used in ${first ? first : "the top folder"}. Every lesson needs its own id.`] });
        } else {
          seen.set(slug, folder);
          lessons.push(entry);
        }
      }
    }
  };
  walk([]);
  folders.sort((a, b) => a.localeCompare(b));
  return { folders, lessons };
}

/** What one folder shows: its sub-folders (with how much is inside them) and the lessons that are directly in it. */
export function folderView(tree: LessonTree, folder: string): { folders: FolderCard[]; lessons: LessonEntry[] } | null {
  if (folder && !tree.folders.includes(folder)) return null;
  const prefix = folder ? `${folder}/` : "";
  const subs = tree.folders.filter((f) => f.startsWith(prefix) && !f.slice(prefix.length).includes("/"));
  return {
    folders: subs.map((p) => {
      const inside = tree.lessons.filter((l) => l.folder === p || l.folder.startsWith(`${p}/`));
      return {
        name: p.slice(prefix.length),
        path: p,
        lessons: inside.length,
        folders: tree.folders.filter((f) => f.startsWith(`${p}/`) && !f.slice(p.length + 1).includes("/")).length,
      };
    }),
    lessons: tree.lessons.filter((l) => l.folder === folder),
  };
}

export const listLessons = (root = LESSONS_DIR): LessonEntry[] => readTree(root).lessons;
export const listFolders = (root = LESSONS_DIR): string[] => readTree(root).folders;

export function getLesson(slug: string, root = LESSONS_DIR): LessonEntry | null {
  if (!LIMITS.slugPattern.test(slug)) return null;
  return readTree(root).lessons.find((l) => l.slug === slug) ?? null;
}

/** Up to `count` other valid videos, picked at random (the one being watched is never among them): what the lesson page offers next. */
export function randomLessons(exceptSlug: string, count: number, root = LESSONS_DIR, random: () => number = Math.random): LessonEntry[] {
  const pool = listLessons(root).filter((l) => l.lesson && l.slug !== exceptSlug);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, Math.max(0, count));
}

/** The existing folder that a name means (ignoring case, as the file system does), or null. */
export function matchFolder(tree: LessonTree, wanted: unknown): string | null {
  const names = parseFolder(wanted);
  if (!names || names.length === 0) return null;
  const key = folderPath(names).toLowerCase();
  return tree.folders.find((f) => f.toLowerCase() === key) ?? null;
}

/** Makes a folder inside `parent` ("" is the top). Folders are made one level at a time, never over an existing one. */
export function createFolder(parent: string, name: string, root = LESSONS_DIR): { ok: true; path: string } | { ok: false; error: string } {
  const problem = folderNameProblem(name);
  if (problem) return { ok: false, error: problem };
  const tree = readTree(root);
  const where = parent ? matchFolder(tree, parent) : "";
  if (where === null) return { ok: false, error: "That folder does not exist." };
  const names = [...(parseFolder(where) ?? []), name.trim()];
  if (names.length > MAX_DEPTH) return { ok: false, error: `Folders can go ${MAX_DEPTH} levels deep.` };
  const target = folderPath(names);
  if (tree.folders.some((f) => f.toLowerCase() === target.toLowerCase())) return { ok: false, error: `There is already a folder called ${name.trim()} here.` };
  try {
    fs.mkdirSync(path.join(root, ...names), { recursive: false });
  } catch (e) {
    return { ok: false, error: `The folder could not be made: ${(e as Error).message}` };
  }
  return { ok: true, path: target };
}

/** The id a new lesson can have: the wanted one, or with -2, -3… when another lesson already has it. */
export function freeId(tree: LessonTree, wanted: string): string {
  const taken = new Set([...tree.lessons.map((l) => l.slug), ...RESERVED]);
  const base = wanted.slice(0, 56).replace(/-+$/, "");
  if (!taken.has(base)) return base;
  for (let n = 2; ; n++) if (!taken.has(`${base}-${n}`)) return `${base}-${n}`;
}

/** Writes a lesson (already checked) into an existing folder; its id is changed if another lesson has it. Returns where it went. */
export function saveLesson(folder: string, lesson: Lesson, root = LESSONS_DIR): { slug: string; folder: string; lesson: Lesson } {
  const tree = readTree(root);
  const where = folder ? matchFolder(tree, folder) : "";
  if (where === null) throw new Error("That folder does not exist.");
  const slug = freeId(tree, lesson.id);
  const saved: Lesson = { ...lesson, id: slug };
  const dir = path.join(root, ...(parseFolder(where) ?? []));
  fs.writeFileSync(path.join(dir, `${slug}.json`), serializeLesson(saved), "utf8");
  return { slug, folder: where, lesson: saved };
}

/** Roughly how long a lesson plays, in minutes (about 2.5 spoken words a second, plus the pauses). */
export function lessonMinutes(lesson: Lesson): number {
  const words = lesson.steps.reduce((sum, s) => sum + s.say.split(/\s+/).length, 0);
  return Math.max(1, Math.round((words / 2.5 + lesson.steps.length * 1.2) / 60));
}
