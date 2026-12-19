// Lesson folders are real folders under content/lessons (DSA, LLD, HLD, DSA/Arrays…). A folder is written "DSA/Arrays":
// names joined by a slash, no leading or trailing slash, "" for the top. Pure, so the browser and the server share it.

/** One folder name: letters, digits, spaces, dashes and underscores. No dots or slashes, so a name can never leave content/lessons. */
export const FOLDER_NAME = /^[A-Za-z0-9][A-Za-z0-9 _-]{0,29}$/;
export const MAX_DEPTH = 3;

/** How long the request for a generated video may be (the page and the server agree on it). */
export const MIN_REQUEST = 6;
export const MAX_REQUEST = 600;

/** The names of a folder path, or null when it is not a valid path. "" and null mean the top. */
export function parseFolder(input: unknown): string[] | null {
  if (input === undefined || input === null || input === "") return [];
  if (typeof input !== "string") return null;
  const names = input.split("/").map((s) => s.trim());
  if (names.length > MAX_DEPTH || !names.every((n) => FOLDER_NAME.test(n))) return null;
  return names;
}

export const folderPath = (names: string[]) => names.join("/");

/** The path as links: "DSA/Arrays" gives DSA and DSA/Arrays. */
export function crumbs(folder: string): { name: string; path: string }[] {
  const names = parseFolder(folder) ?? [];
  return names.map((name, i) => ({ name, path: folderPath(names.slice(0, i + 1)) }));
}

export const parentOf = (folder: string) => folder.split("/").slice(0, -1).join("/");
export const folderLabel = (folder: string) => (folder ? folder.split("/").pop()! : "Video lessons");

/** Why a new folder name is refused, or null when it is fine. */
export function folderNameProblem(name: string): string | null {
  const n = name.trim();
  if (!n) return "Give the folder a name.";
  if (!FOLDER_NAME.test(n)) return "Use letters, digits, spaces, dashes or underscores (up to 30 characters), starting with a letter or digit.";
  return null;
}
