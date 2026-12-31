// Server-only: what is written after an English conversation ends. The words it taught are already known (counted in code
// from what was really heard). Claude adds one thing: a few things I said that could be said in richer words, each with a
// quote that is checked to be word for word in my own turn. It is offered, never graded. If Claude fails, the words stay and
// the page offers to try again.

import { askValidated, claudeAsk } from "../claude/claudeAsk";
import { UPGRADES_MAX, myTurns, type EnglishSession, type Upgrade } from "./english";
import { englishStore, type EnglishStore } from "./englishStore";
import { clip, isVerbatim, type Validation } from "../interview/interviewValidate";
import type { Turn } from "../interview/interviewTypes";
import { inert } from "../interview/interviewPrompts";
import { loadLabels, renderPrompt } from "../claude/promptFile";
import { bullets, fillPrompt } from "../claude/promptTemplate";

const QUOTE_MIN = 3;
const QUOTE_MAX = 200;
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();

/** At most this many turns are shown to Claude (the latest ones), each cut short. */
const TURNS_SHOWN = 60;

export function recapPrompt(turns: Turn[], rejected?: string[]): string {
  const L = loadLabels("english/lines");
  const lines = turns.slice(-TURNS_SHOWN).map((t) => fillPrompt(t.who === "me" ? L.myTurn : L.partnerTurn, { k: t.k, text: oneLine(inert(t.text)).slice(0, 600) }));
  return renderPrompt("english/recap", { upgradesMax: UPGRADES_MAX, quoteMin: QUOTE_MIN, quoteMax: QUOTE_MAX, transcript: lines.join("\n"), rejected: bullets(rejected, 10) });
}

export function validateUpgrades(raw: unknown, turns: Turn[]): Validation<Upgrade[]> {
  if (!isObj(raw) || raw.kind !== "english-recap" || !Array.isArray(raw.upgrades)) return { ok: false, errors: ['the answer must be {"kind":"english-recap","upgrades":[...]}'] };
  const errors: string[] = [];
  const out: Upgrade[] = [];
  if (raw.upgrades.length > UPGRADES_MAX) errors.push(`upgrades must have at most ${UPGRADES_MAX} items, got ${raw.upgrades.length}`);
  raw.upgrades.slice(0, UPGRADES_MAX).forEach((u, i) => {
    const where = `upgrades[${i}]`;
    if (!isObj(u)) return void errors.push(`${where} must be an object`);
    const turn = typeof u.k === "number" ? turns.find((t) => t.k === u.k && t.who === "me") : undefined;
    if (!turn) return void errors.push(`${where}: k must be the number of one of my turns`);
    const said = typeof u.said === "string" ? u.said.trim() : "";
    if (said.length < QUOTE_MIN || said.length > QUOTE_MAX) return void errors.push(`${where}: said must be ${QUOTE_MIN} to ${QUOTE_MAX} characters`);
    if (!isVerbatim(said, turn.text)) return void errors.push(`${where}: "${said.slice(0, 60)}" is not word for word in turn ${turn.k}`);
    const better = typeof u.better === "string" ? clip(u.better, 240) : "";
    const note = typeof u.note === "string" ? clip(u.note, 240) : "";
    if (!better) return void errors.push(`${where}: better must be a non-empty string`);
    if (!note) return void errors.push(`${where}: note must be a non-empty string`);
    out.push({ k: turn.k, said, better, note });
  });
  return errors.length ? { ok: false, errors } : { ok: true, value: out };
}

export type RecapDeps = { ask: (prompt: string) => Promise<string>; store: Pick<EnglishStore, "read" | "write"> };

const failed = (error: string) => ({ state: "failed" as const, upgrades: [] as Upgrade[], error: error.slice(0, 240) });

/** Writes the recap of one ended conversation into its file. Never throws: a failure is kept in the file. */
export async function runRecap(deps: RecapDeps, id: number): Promise<void> {
  const first = deps.store.read(id);
  if (!first) return;
  if (myTurns(first).length === 0) {
    deps.store.write({ ...first, recap: { state: "done", upgrades: [] } }); // nothing was said: nothing to look at
    return;
  }
  deps.store.write({ ...first, recap: { state: "running", upgrades: [] } });
  let recap: EnglishSession["recap"];
  try {
    const res = await askValidated(
      deps,
      (rejected) => recapPrompt(first.turns, rejected),
      (raw) => validateUpgrades(raw, first.turns),
    );
    recap = res.ok ? { state: "done", upgrades: res.value } : failed(res.errors.slice(0, 2).join("; "));
  } catch (e) {
    recap = failed((e as Error).message);
  }
  const latest = deps.store.read(id);
  if (latest) deps.store.write({ ...latest, recap });
}

// ---------------------------------------------------------------------------------------------------------
// In the background: one recap at a time per conversation

const running = ((globalThis as unknown as { __englishRecap?: Set<number> }).__englishRecap ??= new Set<number>());

export const recapRunning = (id: number) => running.has(id);

/** A recap that says "running" with no job behind it (the app was restarted) is a failed one. */
export function settled(s: EnglishSession): EnglishSession {
  return s.recap?.state === "running" && !running.has(s.id) ? { ...s, recap: failed("The recap was interrupted. Try again.") } : s;
}

export const realRecapDeps = (): RecapDeps => ({ ask: (prompt) => claudeAsk(prompt, { system: renderPrompt("english/recap-system", {}) }), store: englishStore });

/** Starts the recap and returns at once; the page polls the conversation. */
export function startRecap(id: number, deps: RecapDeps = realRecapDeps()): void {
  if (running.has(id)) return;
  running.add(id);
  void runRecap(deps, id).finally(() => running.delete(id));
}
