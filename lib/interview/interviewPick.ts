// Chooses what a round is about and writes the interviewer's hidden notes for it (server-only).
//
// DSA: a LeetCode problem from the app's own list, biased to what the practice data says is weak (patterns with the
// lowest mastery, problems flagged for revisit), never harder than the loop's ceiling, preferably one that is not solved
// yet (a blind round should be fresh), and not one used in a recent interview.

import fs from "node:fs";
import path from "node:path";
import { PROBLEMS, PATTERN_CUE, type ProblemDef } from "../problems/problems";
import { levelWithinCeiling, type Level } from "../practice/practiceParse";
import { DEFAULT_PROGRESS, type Progress } from "../progress/progress";
import { patternMastery } from "../progress/study";
import { AVOID_MAX, generateDesign, type DesignQuestion, type DesignTarget, type DesignType } from "./interviewDesign";
import { RESOURCE_DOMAINS, allTopics, topicProgressId } from "../learn/resources/index";
import type { Ceiling, JobContext, Profile, RoundType, Topic } from "./interviewTypes";
import type { Store } from "./interview";

export type ProgressGetter = (id: string) => Progress;
export type TopicPick = { topic: Topic; brief: string };

const WEAKNESS_WEIGHT = 4; // a pattern with no mastery counts 5 times as much as a mastered one
const SOLVED_WEIGHT = 0.1; // already DONE: rarely worth a blind round
const FLAGGED_WEIGHT = 8; // flagged for revisit: come back to it

/** Progress for every problem, read from the same file the app saves to. */
export function progressGetter(file = path.join(process.cwd(), "content", "progress.json")): ProgressGetter {
  let map: Record<string, Partial<Progress>> = {};
  try {
    map = JSON.parse(fs.readFileSync(file, "utf8")).progress ?? {};
  } catch {
    /* nothing saved yet: everything counts as untouched */
  }
  return (id) => ({ ...DEFAULT_PROGRESS, ...(map[id] ?? {}) });
}

/** Problems used by the most recent loops, so back-to-back interviews do not repeat. */
export function recentProblemIds(store: Pick<Store, "listLoops">, limit = 6): string[] {
  const ids: string[] = [];
  for (const loop of store.listLoops().slice(0, limit)) {
    for (const r of loop.rounds) if (r.type === "dsa" && r.topic.kind === "problem" && r.topic.ref) ids.push(r.topic.ref);
  }
  return ids;
}

function weighted<T>(items: T[], weight: (t: T) => number, random: () => number): T {
  const weights = items.map(weight);
  let r = random() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < items.length; i++) {
    r -= weights[i];
    if (r < 0) return items[i];
  }
  return items[items.length - 1];
}

function briefFor(p: ProblemDef): string {
  const cue = PATTERN_CUE[p.pattern];
  return [
    `LeetCode ${p.lcNumber}. ${p.title} (${p.difficulty}).`,
    `Pattern: ${p.pattern}${p.group ? `, ${p.group}` : ""}.`,
    cue ? `When to reach for it: ${cue}` : "",
    `Key idea: ${p.mechanic}`,
    p.also.length ? `It also touches: ${p.also.join(", ")}.` : "",
    "Expected path: clarify the input and limits, say a brute force first, move to the key idea, state time and space, write the code, dry-run an example, discuss edge cases.",
    "Probe: empty or one-element input, duplicates, negative numbers, overflow, and whether the cost they claim matches the loops they wrote.",
  ]
    .filter(Boolean)
    .join("\n");
}

export function pickDsa(opts: { get: ProgressGetter; ceiling: Ceiling; avoid?: string[]; random?: () => number }): TopicPick {
  const random = opts.random ?? Math.random;
  const avoid = new Set(opts.avoid ?? []);
  const allowed = PROBLEMS.filter((p) => levelWithinCeiling(p.difficulty as Level, opts.ceiling));
  const fresh = allowed.filter((p) => !avoid.has(p.id));
  const pool = fresh.length ? fresh : allowed;
  const mastery = new Map(patternMastery(opts.get).map((m) => [m.pattern, m.pct]));
  const p = weighted(
    pool,
    (x) => {
      const weak = 1 + WEAKNESS_WEIGHT * (1 - (mastery.get(x.pattern) ?? 0) / 100);
      const g = opts.get(x.id);
      const state = g.revisit ? FLAGGED_WEIGHT : g.status === "DONE" ? SOLVED_WEIGHT : 1;
      return weak * state;
    },
    random,
  );
  return dsaTopic(p);
}

/** The topic and hidden notes of one known problem. */
function dsaTopic(p: ProblemDef): TopicPick {
  const cue = PATTERN_CUE[p.pattern];
  const hints = [cue ? `Pointer: ${cue}` : "", `Partial approach: ${p.mechanic}`].filter(Boolean);
  return { topic: { kind: "problem", ref: p.id, title: `${p.lcNumber}. ${p.title}`, hints }, brief: briefFor(p) };
}

// ---------------------------------------------------------------------------------------------------------
// LLD and HLD: Claude writes the question (lib/interview/interviewDesign.ts) about the topics I have covered least.
// There is no list of questions here: only the study topics of the matching resource domain, and what I have done with them.

const DESIGN_PATH: Record<DesignType, string> = {
  lld:
    "Expected path: clarify the requirements and the actors, list the entities and how they relate, sketch the classes with their key methods and interfaces, say where a principle or pattern genuinely helps (not forced), walk one use case through the classes, then talk about extending it and about concurrency.",
  hld:
    "Expected path: functional and non-functional requirements, rough numbers (requests per second, storage), the API, the data model, a first high-level design, a deep dive on the part they choose or you ask about, then bottlenecks, scaling, failure handling and the consistency trade-offs.",
};

const DESIGN_PROBE: Record<DesignType, string> = {
  lld: "Probe: what happens when a new type is added, whether a class has more than one reason to change, how they would test it, and thread safety of shared state.",
  hld: "Probe: what breaks first at ten times the load, single points of failure, what they would cache and how it goes stale, and the cost of the consistency they chose.",
};

const DESIGN_LABEL: Record<DesignType, string> = { lld: "Low-level design: classes, interfaces and patterns.", hld: "High-level design: services, data and scale." };

/** How much I still need a topic: not started counts most, done counts nothing, a flag for revisit adds to it. */
const NEED: Record<string, number> = { TODO: 3, ATTEMPTED: 2, LEARNING: 1, DONE: 0 };
const topicNeed = (p: Progress) => (NEED[p.status] ?? 3) + (p.revisit ? 2 : 0);
const RECENT_TOPIC_WEIGHT = 0.25; // a topic used by a recent interview still counts, a quarter as much

const topicsOf = (type: DesignType) => new Map(allTopics(RESOURCE_DOMAINS.find((d) => d.key === type)!).map((t) => [t.id, t]));
const toTarget = (type: DesignType, id: string, t: { title: string; blurb?: string }): DesignTarget => ({ ref: topicProgressId(type, id), title: t.title, blurb: t.blurb });

/** The questions of my most recent design rounds, so Claude is told what not to ask again. */
export function recentDesignTitles(store: Pick<Store, "listLoops">, limit = AVOID_MAX): string[] {
  const titles: string[] = [];
  for (const loop of store.listLoops()) {
    for (const r of loop.rounds) if ((r.type === "lld" || r.type === "hld") && r.topic.title && !r.topic.title.startsWith(INVENTED_PREFIX)) titles.push(r.topic.title);
    if (titles.length >= limit) break;
  }
  return titles.slice(0, limit);
}

/** The study topics of recent design rounds (their refs), so the same topic is not aimed at every time. */
export function recentDesignRefs(store: Pick<Store, "listLoops">, limit = 12): string[] {
  const refs: string[] = [];
  for (const loop of store.listLoops().slice(0, limit)) for (const r of loop.rounds) if ((r.type === "lld" || r.type === "hld") && r.topic.ref) refs.push(r.topic.ref);
  return refs;
}

/** The main topic of a design round and a second one, both from my study list, the least covered favoured. */
export function designTargets(type: DesignType, opts: { get: ProgressGetter; avoid?: string[]; random?: () => number; count?: number }): DesignTarget[] {
  const random = opts.random ?? Math.random;
  const recent = new Set(opts.avoid ?? []);
  const pool = [...topicsOf(type).entries()].map(([id, t]) => toTarget(type, id, t));
  const weight = (t: DesignTarget) => (1 + 3 * topicNeed(opts.get(t.ref))) * (recent.has(t.ref) ? RECENT_TOPIC_WEIGHT : 1);
  const out: DesignTarget[] = [];
  for (let i = 0; i < Math.min(opts.count ?? 2, pool.length); i++) {
    const rest = pool.filter((t) => !out.some((o) => o.ref === t.ref));
    out.push(weighted(rest, weight, random));
  }
  return out;
}

/** What the round's title says when Claude could not write a question: the live interviewer invents it from the topics. */
export const INVENTED_PREFIX = "A design built around ";

function designPick(type: DesignType, targets: DesignTarget[], question: DesignQuestion | null): TopicPick {
  const hints = targets.slice(0, 3).map((t) => `Pointer: ${t.title}${t.blurb ? ` (${t.blurb})` : ""}`);
  const exercised = `Topics from the candidate's own study list that this exercises: ${targets.map((t) => t.title).join("; ")}.`;
  const brief = (question
    ? [
        `${question.title}.`,
        DESIGN_LABEL[type],
        `Prepared scenario (say it in your own words): ${question.scenario}`,
        exercised,
        `What a good answer shows: ${question.note}`,
      ]
    : [
        `No question was prepared. Invent one yourself that a candidate would not have rehearsed: a specific, realistic system that really exercises these topics, said as a short scenario.`,
        DESIGN_LABEL[type],
        exercised,
      ]
  ).concat([DESIGN_PATH[type], DESIGN_PROBE[type]]);
  return { topic: { kind: "resource", ref: targets[0].ref, title: question?.title ?? `${INVENTED_PREFIX}${targets[0].title}`, hints }, brief: brief.join("\n") };
}

// ---------------------------------------------------------------------------------------------------------
// Final: my own projects, from the profile

const list = (items: string[]) => items.filter(Boolean).join(", ");

export function pickFinal(profile: Profile, job?: JobContext | null): TopicPick {
  const projects = profile.projects.filter((p) => p.name.trim());
  const who = [profile.role && `Role: ${profile.role}.`, profile.level && `Level: ${profile.level}.`, profile.companyStyle && `Company style they aim for: ${profile.companyStyle}.`].filter(Boolean);
  const how = [
    "This is the closing conversation with the hiring manager. There is no editor and no coding.",
    "Go deep on their own work: what they personally owned, the decisions and alternatives, what went wrong and what they learned, how they worked with others and handled disagreement. Follow what they say instead of walking a fixed question list, and finish by letting them ask you questions.",
  ];
  const forJob = job
    ? [
        `The interview is for this job${job.company ? ` at ${job.company}` : ""}${job.level ? ` (${job.level})` : ""}: ${job.summary}`,
        job.skills.length ? `Skills the job asks for: ${list(job.skills)}. Find out, through their own work, how well they fit these, and what they would find hard in this job.` : "",
        "Ask why this job and this kind of company, and how their experience would carry over. Do not read the job description out.",
      ].filter(Boolean)
    : [];
  const brief = projects.length
    ? [
        ...who,
        ...forJob,
        profile.about.trim() ? `In their words: ${profile.about.trim()}` : "",
        "Their projects (ask about these, not about invented ones):",
        ...projects.map((p) => `- ${p.name}${p.summary.trim() ? `: ${p.summary.trim()}` : ""}${p.stack.length ? ` (stack: ${list(p.stack)})` : ""}`),
        ...how,
      ]
        .filter(Boolean)
        .join("\n")
    : [
        ...who,
        ...forJob,
        "The candidate has not filled in a profile, so there are no projects to ask about. Ask them to introduce themselves, pick the one project they are proudest of, and go deep on it.",
        ...how,
      ].join("\n");
  const hints = [...projects.flatMap((p) => [p.name, ...p.stack]), ...(job?.skills ?? [])].slice(0, 12);
  return { topic: { kind: "free", ref: null, title: "Your projects and fit", hints }, brief };
}

// ---------------------------------------------------------------------------------------------------------
// One round's topic, whatever the type and however it was asked for

export type PickContext = {
  get: ProgressGetter;
  ceiling: Ceiling;
  profile: Profile;
  /** Earlier problem ids, design titles and topic refs: nothing is picked or written twice in a row. */
  avoid?: string[];
  random?: () => number;
  /** One Claude call; without it a design round falls back to the interviewer inventing its question. */
  ask?: (prompt: string) => Promise<string>;
  /** The job the interview is for: it shapes the design questions and the final conversation. */
  job?: JobContext | null;
};
type Spec = { kind: "auto" } | { kind: "problem" | "resource"; ref: string } | { kind: "free"; title: string };

const GENERIC_PATH: Record<string, string> = {
  dsa: "Expected path: clarify the input and limits, say a brute force first, move to a better idea, state time and space, write the code, dry-run an example, discuss edge cases.",
  lld: DESIGN_PATH.lld,
  hld: DESIGN_PATH.hld,
  final: "Go deep on their own work: what they owned, the decisions and alternatives, what they learned, and end by letting them ask questions.",
};

async function designFor(type: DesignType, targets: DesignTarget[], ctx: PickContext): Promise<TopicPick> {
  const question = ctx.ask ? await generateDesign({ type, targets, avoid: (ctx.avoid ?? []).filter((a) => !a.startsWith("r-")), profile: ctx.profile, job: ctx.job }, { ask: ctx.ask }) : null;
  return designPick(type, targets, question);
}

/** The topic and hidden notes for one round: picked automatically, or built from the topic the candidate chose. */
export async function pickTopic(type: RoundType, spec: Spec, ctx: PickContext): Promise<TopicPick | { error: string }> {
  const refs = (ctx.avoid ?? []).filter((a) => a.startsWith("r-"));
  if (spec.kind === "auto") {
    if (type === "dsa") return pickDsa({ get: ctx.get, ceiling: ctx.ceiling, avoid: ctx.avoid, random: ctx.random });
    if (type === "final") return pickFinal(ctx.profile, ctx.job);
    return designFor(type, designTargets(type, { get: ctx.get, avoid: refs, random: ctx.random }), ctx);
  }
  if (spec.kind === "free") {
    const title = spec.title.trim();
    const brief = [
      `The candidate chose this topic for the round: ${title}.`,
      type === "final" ? "Make it the focus of the conversation about their own experience." : "Build the round around it: pose a fitting question and keep the follow-ups on it.",
      GENERIC_PATH[type],
    ].join("\n");
    return { topic: { kind: "free", ref: null, title, hints: [] }, brief };
  }
  if (spec.kind === "problem") {
    if (type !== "dsa") return { error: "A problem can only be chosen for a DSA round." };
    const p = PROBLEMS.find((x) => x.id === spec.ref);
    return p ? dsaTopic(p) : { error: `There is no problem "${spec.ref}".` };
  }
  // the rest is a study topic (resource): it becomes the main topic of a question Claude writes
  if (type !== "lld" && type !== "hld") return { error: "A study topic can only be chosen for an LLD or HLD round." };
  const prefix = `r-${type}-`;
  const id = spec.ref.startsWith(prefix) ? spec.ref.slice(prefix.length) : "";
  const chosen = topicsOf(type).get(id);
  if (!chosen) return { error: `There is no ${type.toUpperCase()} topic "${spec.ref}".` };
  const second = designTargets(type, { get: ctx.get, avoid: [...refs, spec.ref], random: ctx.random, count: 2 }).filter((t) => t.ref !== spec.ref)[0];
  return designFor(type, [toTarget(type, id, chosen), ...(second ? [second] : [])], ctx);
}
