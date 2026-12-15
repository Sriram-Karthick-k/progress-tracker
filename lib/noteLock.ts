// Locked notebook paths: a locked FOLDER or a locked single NOTE is READ-ONLY. Nothing inside can
// be edited, created or deleted, and a folder that holds a locked note cannot be deleted.
//
// Enforced on the server (app/api/notes/route.ts answers 403) and mirrored in the UI (edit button,
// tree menu) so the controls are not even offered. This file has no Node imports on purpose:
// client components import it too.
//
//   ["cheat-sheets"]          the whole folder (and everything in it) is locked
//   ["practice"]              every practice session (DSA and MySQL), and the rules in practice/overview.md.
//                             A session's status is changed on the Practice page, not in the editor.
//   ["interviews"]            one folder per voice interview (interview-NNN/: its report and a file per round); written by the app only
//   ["some-folder", "note"]   would lock a single note; the rest of that folder stays editable
//
// To unlock something, remove it from this list. Matching is case-insensitive because Windows treats
// "Cheat-Sheets" and "cheat-sheets" as the same folder.
export const LOCKED_FOLDERS: string[][] = [["cheat-sheets"], ["practice"], ["interviews"]];

export const LOCKED_MESSAGE = "This is locked: it cannot be edited or deleted.";
export const LOCKED_PARENT_MESSAGE = "This folder holds a locked note, so the folder cannot be deleted.";

const norm = (slug: string[]) => slug.map((s) => s.toLowerCase());
const startsWith = (a: string[], prefix: string[]) => prefix.length <= a.length && prefix.every((p, i) => a[i] === p);

/** True when `slug` is a locked path, or is inside one. */
export function isLocked(slug: string[]): boolean {
  const s = norm(slug);
  if (!s.length) return false; // the notes root itself is not a note
  return LOCKED_FOLDERS.some((l) => startsWith(s, norm(l)));
}

/** True when `slug` is a folder with a locked path inside it (so deleting the folder would delete that). */
export function containsLocked(slug: string[]): boolean {
  const s = norm(slug);
  if (!s.length) return false;
  return LOCKED_FOLDERS.some((l) => l.length > s.length && startsWith(norm(l), s));
}
