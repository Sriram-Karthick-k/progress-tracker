// Turning a checked build request into the rounds of a new loop (server-only): picks each round's topic, has Claude
// write the question of the design rounds, and sets up the empty workspace. The route only reads the request and saves.

import type { BuildRequest } from "./interviewBuild";
import { pickTopic, type ProgressGetter } from "./interviewPick";
import { newRound } from "./interviewState";
import type { JobContext, LoopSettings, Profile, Round, RoundType } from "./interviewTypes";

export type CreateContext = {
  get: ProgressGetter;
  profile: Profile;
  settings: LoopSettings;
  /** The job description the rounds were planned from (an interview made from one). */
  job?: JobContext | null;
  /** Problem ids, design questions and design topic refs from recent interviews. */
  avoid: string[];
  /** One Claude call. Without it, or when it fails, a design round's question is left for the interviewer to invent. */
  ask?: (prompt: string) => Promise<string>;
  random?: () => number;
};

export type Created = { ok: true; rounds: Round[] } | { ok: false; error: string };

export async function createRounds(request: BuildRequest, ctx: CreateContext): Promise<Created> {
  const used: string[] = []; // what this request has picked so far: no two rounds get the same problem or question
  const chains = new Map<RoundType, Promise<unknown>>(); // rounds of one type go one after the other, so the later one knows the earlier

  const results = await Promise.all(
    request.rounds.map((spec, i) => {
      const before = chains.get(spec.type) ?? Promise.resolve();
      const step = before.then(async () => {
        const picked = await pickTopic(spec.type, spec.topic, {
          get: ctx.get,
          ceiling: spec.ceiling ?? request.settings.ceiling ?? ctx.settings.ceiling,
          profile: ctx.profile,
          avoid: [...ctx.avoid, ...used],
          random: ctx.random,
          ask: ctx.ask,
          job: ctx.job,
        });
        if (!("error" in picked)) used.push(picked.topic.title, ...(picked.topic.ref ? [picked.topic.ref] : []));
        return { i, spec, picked };
      });
      chains.set(spec.type, step);
      return step;
    }),
  );

  const rounds: Round[] = [];
  for (const { i, spec, picked } of results) {
    if ("error" in picked) return { ok: false, error: `Round ${i + 1}: ${picked.error}` };
    rounds.push(newRound({ i, type: spec.type, topic: picked.topic, brief: picked.brief, timeBoxMin: spec.timeBoxMin }));
  }
  return { ok: true, rounds };
}
