// How a model hands back a slide lesson. Not JSON: a slide is a long piece of HTML with quotes and brackets everywhere, and one
// missing backslash in a JSON string would spoil the whole lesson. Sections start with a line `@@ name`, and what follows is taken as it is.
//
//   @@ folder / id / title / summary / chips / recap / style / defs     once
//   @@ asset name                                                       a picture the lesson draws itself, as often as it likes
//   @@ step, then @@ say / @@ cues / @@ slide                           once per step
//
// The result is the lesson object (version 2) that validateLesson checks. Pure.

export type SlideReply = { ok: true; folder: string | null; lesson: Record<string, unknown> } | { ok: false; errors: string[] };

const NAMES = ["folder", "id", "title", "summary", "chips", "recap", "style", "defs", "asset", "step", "say", "cues", "slide"] as const;
type Name = (typeof NAMES)[number];
const DIRECTIVE = /^@@[ \t]+([a-z]+)(?:[ \t]+([a-z][a-z0-9-]*))?[ \t]*$/;

/** Whether a reply is written in this format (it has at least one `@@ name` line). */
export const isSlideReply = (text: string): boolean => text.split("\n").some((l) => DIRECTIVE.test(l.replace(/\r$/, "")));

const list = (s: string) => s.split(/\||\n/).map((x) => x.replace(/^\s*[-•*]\s+/, "").trim()).filter(Boolean);
const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();

export function parseSlideReply(text: string): SlideReply {
  const errors: string[] = [];
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  // a code fence round the whole reply is not part of it
  while (lines.length && /^\s*```/.test(lines[0])) lines.shift();
  while (lines.length && /^\s*```\s*$/.test(lines[lines.length - 1])) lines.pop();

  const head: Partial<Record<Name, string>> = {};
  const assets: Record<string, string> = {};
  let assetName = "";
  const steps: { say?: string; cues?: string; slide?: string }[] = [];
  let at: Name | null = null;
  let buf: string[] = [];
  const flush = () => {
    if (at === null) return;
    const value = buf.join("\n").replace(/^\n+|\s+$/g, "");
    buf = [];
    if (at === "step") return;
    if (at === "asset") {
      if (assets[assetName] !== undefined) return void errors.push(`\`@@ asset ${assetName}\` is there twice.`);
      assets[assetName] = value;
      return;
    }
    if (at === "say" || at === "cues" || at === "slide") {
      const step = steps[steps.length - 1];
      if (!step) return void errors.push(`\`@@ ${at}\` comes before the first \`@@ step\`: each slide starts with a line \`@@ step\`.`);
      if (step[at] !== undefined) return void errors.push(`Step ${steps.length} has \`@@ ${at}\` twice.`);
      step[at] = value;
      return;
    }
    if (head[at] !== undefined) return void errors.push(`\`@@ ${at}\` is there twice.`);
    head[at] = value;
  };

  for (const raw of lines) {
    const m = raw.match(DIRECTIVE);
    if (!m) {
      if (at !== null) buf.push(raw);
      continue; // words before the first section (a greeting) are ignored
    }
    flush();
    const name = m[1] as Name;
    if (!NAMES.includes(name)) {
      errors.push(`\`@@ ${name}\` is not a section. The sections are ${NAMES.map((n) => `@@ ${n}`).join(", ")}.`);
      at = null;
      continue;
    }
    at = name;
    if (name === "asset") {
      if (!m[2]) {
        errors.push("`@@ asset` needs a name: `@@ asset ring-buffer`, then the whole <svg viewBox=…> of the picture.");
        at = null;
        continue;
      }
      assetName = m[2];
    } else if (m[2]) errors.push(`\`@@ ${name}\` takes no name (\`${m[2]}\`): only \`@@ asset name\` does.`);
    if (name === "step") steps.push({});
  }
  flush();

  if (steps.length === 0) errors.push("The reply has no `@@ step` sections: every slide starts with a line `@@ step`, then `@@ say`, optional `@@ cues`, `@@ slide`.");
  if (errors.length) return { ok: false, errors: errors.slice(0, 12) };

  const folder = oneLine(head.folder ?? "");
  const lesson: Record<string, unknown> = {
    version: 2,
    id: oneLine(head.id ?? ""),
    title: oneLine(head.title ?? ""),
    summary: oneLine(head.summary ?? ""),
    ...(head.chips ? { chips: list(head.chips) } : {}),
    ...(head.recap ? { recap: list(head.recap) } : {}),
    ...(head.style ? { style: head.style } : {}),
    ...(head.defs ? { defs: head.defs } : {}),
    ...(Object.keys(assets).length ? { assets } : {}),
    steps: steps.map((s) => ({ say: oneLine(s.say ?? ""), slide: s.slide ?? "", ...(s.cues ? { cues: list(s.cues) } : {}) })),
  };
  return { ok: true, folder: !folder || /^(none|null|-)$/i.test(folder) ? null : folder, lesson };
}

// ---- a patch: only the pieces that were wrong -------------------------------------------------------------------------------------------
// When a lesson is rejected, the model does not write all of it again: it sends back just the slides it fixes, as `@@ step 7` (the number of
// the slide in the lesson) followed by the sections that change (`@@ slide` and, if the words change, `@@ say` and `@@ cues`). The pieces that
// belong to the whole lesson (`@@ title`, `@@ summary`, `@@ chips`, `@@ recap`, `@@ style`, `@@ defs`, `@@ asset name`) replace what the lesson had.

export type StepPatch = { n: number; say?: string; cues?: string[]; slide?: string };
export type SlidePatch = { steps: StepPatch[]; head: Record<string, unknown>; assets: Record<string, string> };

const PATCH_HEAD = ["id", "title", "summary", "chips", "recap", "style", "defs"] as const;
const PATCH_DIRECTIVE = /^@@[ \t]+([a-z]+)(?:[ \t]+([a-z0-9][a-z0-9-]*))?[ \t]*$/;

/** Whether a reply is a patch: it names slides by number (`@@ step 7`). */
export const isSlidePatch = (text: string): boolean => text.split("\n").some((l) => /^@@[ \t]+step[ \t]+\d+[ \t]*$/.test(l.replace(/\r$/, "")));

export function parseSlidePatch(text: string): { ok: true; patch: SlidePatch } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  while (lines.length && /^\s*```/.test(lines[0])) lines.shift();
  while (lines.length && /^\s*```\s*$/.test(lines[lines.length - 1])) lines.pop();

  const patch: SlidePatch = { steps: [], head: {}, assets: {} };
  let at: string | null = null;
  let arg = "";
  let buf: string[] = [];
  const flush = () => {
    if (at === null) return;
    const value = buf.join("\n").replace(/^\n+|\s+$/g, "");
    buf = [];
    const step = patch.steps[patch.steps.length - 1];
    if (at === "step") return;
    if (at === "say" || at === "cues" || at === "slide") {
      if (!step) return void errors.push(`\`@@ ${at}\` comes before any \`@@ step N\`: name the slide you are fixing first, for example \`@@ step 7\`.`);
      if (at === "say") step.say = oneLine(value);
      else if (at === "cues") step.cues = list(value);
      else step.slide = value;
      return;
    }
    if (at === "asset") {
      patch.assets[arg] = value;
      return;
    }
    if (at === "chips") patch.head.chips = list(value);
    else if (at === "recap") patch.head.recap = list(value);
    else if (at === "style" || at === "defs") patch.head[at] = value;
    else patch.head[at] = oneLine(value);
  };

  for (const raw of lines) {
    const m = raw.match(PATCH_DIRECTIVE);
    if (!m) {
      if (at !== null) buf.push(raw);
      continue;
    }
    flush();
    const name = m[1];
    arg = m[2] ?? "";
    if (name === "step") {
      if (!/^\d+$/.test(arg)) {
        errors.push("`@@ step` needs the number of the slide it replaces: `@@ step 7`.");
        at = null;
        continue;
      }
      patch.steps.push({ n: +arg });
      at = "step";
    } else if (name === "asset") {
      if (!arg) {
        errors.push("`@@ asset` needs a name: `@@ asset ring-buffer`.");
        at = null;
        continue;
      }
      at = "asset";
    } else if (["say", "cues", "slide", ...PATCH_HEAD].includes(name)) at = name;
    else {
      errors.push(`\`@@ ${name}\` is not a section of a fix. Use \`@@ step N\` with \`@@ slide\` (and \`@@ say\`, \`@@ cues\` if they change), or \`@@ ${PATCH_HEAD.join("\`, \`@@ ")}\`, \`@@ asset name\`.`);
      at = null;
    }
  }
  flush();
  if (patch.steps.length === 0 && Object.keys(patch.head).length === 0 && Object.keys(patch.assets).length === 0) errors.push("The reply holds no fix. Reply with `@@ step N` and the corrected `@@ slide` for each slide you change.");
  patch.steps.forEach((s) => s.slide === undefined && s.say === undefined && errors.push(`\`@@ step ${s.n}\` has nothing in it: give its corrected \`@@ slide\`.`));
  return errors.length ? { ok: false, errors: errors.slice(0, 10) } : { ok: true, patch };
}

/** The lesson with the patch applied: the slides it names replaced (what it leaves out stays), and the lesson-level pieces it gives. */
export function applyPatch(lesson: Record<string, unknown>, patch: SlidePatch): { ok: true; lesson: Record<string, unknown> } | { ok: false; errors: string[] } {
  const steps = Array.isArray(lesson.steps) ? (lesson.steps as { say?: string; slide?: string; cues?: string[] }[]) : [];
  const errors: string[] = [];
  const next = steps.map((s) => ({ ...s }));
  for (const p of patch.steps) {
    if (p.n < 1 || p.n > steps.length) {
      errors.push(`There is no step ${p.n}: the lesson has ${steps.length} steps, numbered from 1.`);
      continue;
    }
    const old = steps[p.n - 1];
    const changedWords = p.say !== undefined && p.say !== old.say;
    next[p.n - 1] = {
      say: p.say ?? old.say,
      slide: p.slide ?? old.slide,
      // the cues belong to the words: new words with no new cues have none
      ...(p.cues ? (p.cues.length ? { cues: p.cues } : {}) : changedWords ? {} : old.cues ? { cues: old.cues } : {}),
    };
  }
  if (errors.length) return { ok: false, errors };
  const merged: Record<string, unknown> = { ...lesson, ...patch.head, steps: next };
  if (Object.keys(patch.assets).length) merged.assets = { ...((lesson.assets as Record<string, string> | undefined) ?? {}), ...patch.assets };
  return { ok: true, lesson: merged };
}
