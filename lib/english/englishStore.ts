// Server-only storage of the English practice: one JSON file per conversation under data/practice/english/ (git-ignored,
// like the practice answers and the interview loops). Every write goes through a temp file and a rename, so a crash never
// leaves half a file (lib/interview/interview.ts has the helper). Rules live in lib/english/english.ts.

import fs from "node:fs";
import path from "node:path";
import { ENGLISH_SCHEMA_VERSION, knownWords, newSession, type EnglishSession, type KnownWord } from "./english";
import { readJson, writeJsonAtomic } from "../interview/interview";

const isId = (n: number) => Number.isInteger(n) && n > 0;

/** A store rooted at `root`. The app uses the default one below; tests pass a temporary folder. */
export function createEnglishStore(root: string) {
  const file = (id: number) => path.join(root, `${id}.json`);

  function ids(): number[] {
    if (!fs.existsSync(root)) return [];
    return fs
      .readdirSync(root)
      .map((f) => /^(\d+)\.json$/.exec(f)?.[1])
      .filter((x): x is string => !!x)
      .map(Number);
  }

  function read(id: number): EnglishSession | null {
    if (!isId(id)) return null;
    const s = readJson<EnglishSession>(file(id));
    return s && typeof s === "object" && s.id === id && Array.isArray(s.turns) && Array.isArray(s.words) ? s : null;
  }

  function write(s: EnglishSession): void {
    if (!isId(s.id)) throw new Error("A conversation needs a whole number id of 1 or more.");
    writeJsonAtomic(file(s.id), { ...s, v: ENGLISH_SCHEMA_VERSION });
  }

  function create(topic: string | null, now: string): EnglishSession {
    const id = Math.max(0, ...ids()) + 1;
    const s = newSession(id, topic, now);
    write(s);
    return s;
  }

  /** Every conversation, newest first. */
  function list(): EnglishSession[] {
    return ids()
      .map(read)
      .filter((s): s is EnglishSession => s !== null)
      .sort((a, b) => b.id - a.id);
  }

  function remove(id: number): boolean {
    if (!isId(id) || !fs.existsSync(file(id))) return false;
    fs.rmSync(file(id), { force: true });
    return true;
  }

  const words = (): KnownWord[] => knownWords(list());

  return { root, read, write, create, list, remove, words };
}

export type EnglishStore = ReturnType<typeof createEnglishStore>;

/** The store the app uses. `PRACTICE_ENGLISH_DIR` points it elsewhere, so a test server never touches the real conversations. */
export const englishStore = createEnglishStore(process.env.PRACTICE_ENGLISH_DIR || path.join(process.cwd(), "data", "practice", "english"));
