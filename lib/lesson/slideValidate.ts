// A version 2 (slides) lesson, made usable. Almost nothing is refused: a script is cut out of a slide, symbols in the spoken words become words,
// a cue that is not in the narration is dropped, a text that is too long is shortened. Only what cannot be put right is an error, and each is one
// sentence that starts with the step it is about (`Step 7: …`) so that the model can send back just that slide (see lib/lesson/lessonGen.ts). Pure.

import { ASSET_NAMES } from "./assets";
import { cleanMarkup, cutAt, slugOf, speakable } from "./clean";
import { findPhrase } from "./slide";
import { LIMITS, SLIDE, type SlideLesson, type SlideStep } from "./types";

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

export type SlideCheck = { ok: true; lesson: SlideLesson } | { ok: false; errors: string[] };

export function validateSlides(input: Record<string, unknown>): SlideCheck {
  const errors: string[] = [];
  const bad = (msg: string) => errors.length < 30 && errors.push(msg);

  const rawSteps = Array.isArray(input.steps) ? input.steps : [];
  if (rawSteps.length < LIMITS.steps[0]) return { ok: false, errors: [`\`steps\`: a lesson needs at least ${LIMITS.steps[0]} slides, and this one has ${rawSteps.length}.`] };

  const steps: SlideStep[] = [];
  rawSteps.slice(0, LIMITS.steps[1]).forEach((step, i) => {
    const at = `Step ${i + 1}`;
    if (!isObj(step)) return bad(`${at} must be an object with \`say\` and \`slide\`.`);
    const say = typeof step.say === "string" ? speakable(step.say, LIMITS.say) : "";
    if (!say) return bad(`${at}: \`say\` is required: the words spoken for this slide.`);
    const slide = typeof step.slide === "string" ? cleanMarkup(step.slide, "slide").trim() : "";
    if (slide.length < 10) return bad(`${at}: \`slide\` is required: the HTML, CSS and SVG of the picture.`);
    if (slide.length > SLIDE.maxSlide) return bad(`${at}: the slide is ${slide.length} characters; the most is ${SLIDE.maxSlide}. Make the picture simpler, and put repeated styling in the lesson's \`style\`.`);
    // a cue that is not in the words is dropped: the slide starts that part at the beginning of the voice instead
    const words = say.split(/\s+/);
    const cues = Array.isArray(step.cues) ? step.cues.filter((c): c is string => typeof c === "string" && c.trim().length > 0 && c.length <= SLIDE.maxCue && findPhrase(words, c) >= 0).slice(0, SLIDE.maxCues) : [];
    steps.push({ say, slide, ...(cues.length ? { cues } : {}) });
  });
  if (errors.length) return { ok: false, errors };

  const style = typeof input.style === "string" ? cleanMarkup(input.style, "style").slice(0, SLIDE.maxStyle) : "";
  const defs = typeof input.defs === "string" ? cleanMarkup(input.defs, "defs").slice(0, SLIDE.maxDefs) : "";
  const assets: Record<string, string> = {};
  if (isObj(input.assets)) {
    for (const [name, svg] of Object.entries(input.assets).slice(0, SLIDE.maxAssets)) {
      if (!/^[a-z][a-z0-9-]{0,30}$/.test(name) || ASSET_NAMES.includes(name as never) || typeof svg !== "string" || !/^\s*<svg\b[^>]*\bviewBox\s*=/i.test(svg)) continue; // not usable: left out
      assets[name] = cleanMarkup(svg, "slide").slice(0, SLIDE.maxAsset);
    }
  }

  const id = slugOf(input.id, slugOf(input.title));
  const title = cutAt(input.title, LIMITS.title) || id.replace(/-/g, " ");
  const summary = cutAt(input.summary, LIMITS.summary) || cutAt(steps[0].say, LIMITS.summary);
  const chips = Array.isArray(input.chips) ? input.chips.filter((c): c is string => typeof c === "string" && c.trim() !== "").slice(0, LIMITS.chips).map((c) => cutAt(c, LIMITS.chip)) : [];
  const recap = Array.isArray(input.recap) ? input.recap.filter((r): r is string => typeof r === "string" && r.trim() !== "").slice(0, LIMITS.recap[1]).map((r) => cutAt(r, LIMITS.recapLine)) : [];
  return {
    ok: true,
    lesson: {
      version: 2,
      id,
      title,
      summary,
      ...(chips.length ? { chips } : {}),
      ...(recap.length ? { recap } : {}),
      ...(style ? { style } : {}),
      ...(defs ? { defs } : {}),
      ...(Object.keys(assets).length ? { assets } : {}),
      steps,
    },
  };
}
