// Writes content/lessons/DSA/container-with-most-water.json by RUNNING the two-pointer algorithm, so every number in the
// lesson (areas, best so far, pointer positions) is one the code computed, not one that was typed.
// Run: npx tsx scripts/lessons/container-water.ts

import fs from "node:fs";
import path from "node:path";
import { LessonBuilder, band, box, chip, gone, pointer, set, text } from "../../lib/lesson/build";
import { serializeLesson } from "../../lib/lesson/serialize";
import type { Lesson, Op, Tone } from "../../lib/lesson/types";

export const HEIGHTS = [1, 8, 6, 2, 5, 4, 8, 3, 7];
const id = (i: number) => `h${i}`;

/** The tone of every box for a pointer pair: left is green, right is indigo, outside the pair is dimmed. */
const tones = (n: number, l: number, r: number): Tone[] =>
  Array.from({ length: n }, (_, i) => (i === l ? "good" : i === r ? "accent" : i < l || i > r ? "dim" : "neutral"));

export function buildContainerWater(h: number[] = HEIGHTS): Lesson {
  const n = h.length;
  const area = (a: number, c: number) => Math.min(h[a], h[c]) * (c - a);
  // the answer the walk will reach, found the same way, for the written summary
  let answer = 0;
  for (let lo = 0, hi = n - 1; lo < hi; h[lo] < h[hi] ? lo++ : hi--) answer = Math.max(answer, area(lo, hi));
  const b = new LessonBuilder({
    id: "container-with-most-water",
    title: "Container With Most Water",
    summary: "Find the two walls that hold the most water, in one pass with two pointers.",
    chips: ["Two pointers", "Array", "Time O(n)", "Space O(1)"],
    recap: [
      "Two walls hold water up to the shorter one, across the gap between them: area = min(left, right) × distance.",
      "Start with a pointer at each end, the widest container there is, and note its area.",
      "The shorter wall limits the height, so moving the taller wall inward can only make the container smaller. Always move the shorter wall.",
      `Repeat until the pointers meet, keeping the best area seen. For these walls the best is ${answer}.`,
      "One pass and no extra memory: O(n) time, O(1) space.",
    ],
  });

  // What each box looks like on screen, so a step only changes the boxes that differ.
  let shown: Tone[] = Array(n).fill("neutral");
  const retone = (want: Tone[]): Op[] => want.flatMap((t, i) => (t === shown[i] ? [] : [set(id(i), { tone: t })]));

  // 1. the problem
  b.step(
    "Each number is the height of a wall. Pick any two walls and they hold water up to the shorter one, across the gap between them. We want the pair that holds the most.",
    ...h.map((v, i) => box(id(i), v, { caption: String(i) })),
  );

  // 2. start at the ends
  let l = 0;
  let r = n - 1;
  b.step(
    "Checking every pair works, but it takes quadratic time. There is a faster way. Start with the widest container: the first wall and the last wall.",
    pointer("pl", id(l), "L", { tone: "good" }),
    pointer("pr", id(r), "R", { tone: "accent" }),
    chip("cl", "L", l),
    chip("cr", "R", r),
    ...retone(tones(n, l, r)),
  );
  shown = tones(n, l, r);

  // 3. measure the first pair
  let best = area(l, r);
  let bestL = l;
  let bestR = r;
  let lastLevel = Math.min(h[l], h[r]);
  b.step(
    `The left wall is ${h[l]} and the right wall is ${h[r]}. Water only rises to the shorter wall, so the level is ${lastLevel}. The gap is ${r - l}, so the area is ${best}. That is our best so far.`,
    band("water", id(l), id(r), lastLevel, { label: `area ${best}` }),
    text("calc", `Level is the shorter wall: \`min(${h[l]}, ${h[r]}) × ${r - l} = ${best}\``),
    chip("carea", "area", best),
    chip("cbest", "best", best, { tone: "accent" }),
  );

  // 4. the idea: only the shorter wall is worth moving
  const shorter = h[l] < h[r] ? "left" : "right";
  const warned = shorter === "left" ? l : r;
  b.step(
    `Now the key idea. Moving the ${shorter === "left" ? "right" : "left"} pointer inward cannot help: the level is still capped by the short ${shorter} wall, and the gap only shrinks. The only move that can improve things is to move the shorter wall.`,
    set(id(warned), { tone: "warn" }),
    text("move", `Only the shorter wall is worth moving: here, the ${shorter} one`, { tone: "warn" }),
  );
  shown[warned] = "warn";

  // 5. walk the pointers: move the shorter wall, measure the new pair
  let stepNo = 0;
  for (;;) {
    const moved = h[l] < h[r] ? "left" : "right";
    if (moved === "left") l++;
    else r--;
    if (l >= r) break;
    stepNo++;

    const a = area(l, r);
    const gap = r - l;
    const level = Math.min(h[l], h[r]);
    const improved = a > best;
    if (improved) {
      best = a;
      bestL = l;
      bestR = r;
    }
    const tie = h[l] === h[r];
    const nextMove = h[l] < h[r] ? "left" : "right";
    const verdict = improved ? "A new best." : `Not better than ${best}.`;
    const measure = `The level is ${level}, the gap is ${gap}, and the area is ${a}.`;

    let say: string;
    if (stepNo === 1) say = `So the ${moved} pointer steps in. Now the walls are ${h[l]} and ${h[r]}. ${measure} ${verdict} The ${nextMove} wall is the shorter one now, so the ${nextMove} pointer moves next.`;
    else if (tie) say = `The ${moved} pointer steps in. Two walls of the same height, ${h[l]} and ${h[r]}. ${measure} ${verdict} With equal walls either side can move, so we move the right one.`;
    else if (stepNo === 2) say = `The ${moved} pointer steps in. The walls are ${h[l]} and ${h[r]}. ${level < lastLevel ? `The level drops to ${level}` : `The level is ${level}`}, the gap is ${gap}, and the area is ${a}. ${verdict} The ${nextMove} wall is still the shorter one, so it moves again.`;
    else say = `Walls ${h[l]} and ${h[r]}. Level ${level}, gap ${gap}, area ${a}. ${verdict}${l + 1 === r ? " The pointers are about to meet." : ""}`;
    lastLevel = level;

    const want = tones(n, l, r);
    b.step(
      say,
      ...retone(want),
      set("pl", { at: id(l) }),
      set("pr", { at: id(r) }),
      set("water", { from: id(l), to: id(r), level, label: `area ${a}`, tone: improved ? "good" : "neutral" }),
      set("calc", { text: `Level is the shorter wall: \`min(${h[l]}, ${h[r]}) × ${gap} = ${a}\`` }),
      set("move", { text: tie ? "Equal walls: either can move, we move R" : `The ${nextMove} wall is shorter, so move ${nextMove === "left" ? "L" : "R"}` }),
      set("cl", { value: String(l) }),
      set("cr", { value: String(r) }),
      set("carea", { value: String(a), tone: improved ? "good" : "neutral" }),
      set("cbest", { value: String(best) }),
    );
    shown = want;
  }

  // 6. the answer
  b.step(
    `The pointers meet, so we are done. The best container is the wall of height ${h[bestL]} at position ${bestL} and the wall of height ${h[bestR]} at position ${bestR}. It holds ${best}.`,
    gone("pl"),
    gone("pr"),
    gone("water"),
    gone("move"),
    band("best", id(bestL), id(bestR), Math.min(h[bestL], h[bestR]), { label: `best ${best}`, tone: "good" }),
    ...retone(h.map((_, i): Tone => (i === bestL || i === bestR ? "good" : "neutral"))),
    set("calc", { text: `The best pair: \`min(${h[bestL]}, ${h[bestR]}) × ${bestR - bestL} = ${best}\``, tone: "good" }),
    set("cl", { value: String(bestL) }),
    set("cr", { value: String(bestR) }),
    set("carea", { value: String(best), tone: "good" }),
  );

  // 7. the cost
  b.step(
    "Every step moves one pointer inward, so there are fewer than n steps. That is O of n time, and it needs no extra memory, so O of 1 space.",
    text("cost", "One pass, two pointers, no extra memory", { tone: "accent" }),
    chip("ctime", "time", "O(n)", { tone: "accent" }),
    chip("cspace", "space", "O(1)", { tone: "accent" }),
  );

  return b.build();
}

if (require.main === module) {
  const lesson = buildContainerWater();
  const file = path.join(__dirname, "..", "..", "content", "lessons", "DSA", `${lesson.id}.json`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, serializeLesson(lesson));
  console.log(`wrote ${path.relative(process.cwd(), file)} (${lesson.steps.length} steps)`);
}
