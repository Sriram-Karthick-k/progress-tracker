// Server-only: the prompts the app sends to Claude are plain files, content/prompts/<area>/<name>.md. A file holds only the prompt text
// (syntax: lib/claude/promptTemplate.ts). It is read again every time it is used, so an edit applies at once, with no rebuild.

import fs from "node:fs";
import path from "node:path";
import { fillPrompt, labelsOf, type PromptValues } from "./promptTemplate";

export const promptsDir = () => process.env.PROMPTS_DIR || path.join(process.cwd(), "content", "prompts");

/** The prompt file as it is on disk, with its ${values} still in it. `name` is like "practice/generate". */
export function loadPrompt(name: string): string {
  if (!/^[a-z0-9-]+(\/[a-z0-9-]+)*$/.test(name)) throw new Error(`"${name}" is not a prompt name (area/name)`);
  return fs.readFileSync(path.join(promptsDir(), `${name}.md`), "utf8");
}

/** The pieces of wording a prompt keeps for the parts the code builds from data: a file of `key: text` lines. */
export function loadLabels(name: string): Record<string, string> {
  return labelsOf(loadPrompt(name));
}

/** The prompt with its ${values} filled in. The error says which file is wrong. */
export function renderPrompt(name: string, values: PromptValues, opts: { join?: boolean } = {}): string {
  try {
    return fillPrompt(loadPrompt(name), values, opts);
  } catch (e) {
    throw new Error(`content/prompts/${name}.md: ${(e as Error).message}`);
  }
}
