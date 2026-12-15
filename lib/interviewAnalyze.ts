// Server-only: the analysis jobs that turn a finished round into numbers, emotions and a score, and a finished loop into
// its report and its Notebook note (contracts/interview-api.md "Analysis").
//
// Steps of a round: delivery (counted in code, never by Claude), affect (one Claude call), rubric (one Claude call).
// Each Claude answer is checked by lib/interviewValidate.ts, including that every quote is word for word in the turn it
// cites; a rejected answer is asked for once more with the reasons, then that part is marked failed. The delivery
// numbers are kept whatever happens, so a round never ends up empty.
//
// One job runs at a time per loop (later ones queue). Everything outside the Claude call goes through `deps`, so the
// logic is tested without a Claude process.

import { MODEL } from "./claudeRun";
import { askValidated, claudeAsk, extractJson } from "./claudeAsk";
import { store as realStore, type Store } from "./interview";
import { deliveryMetrics } from "./interviewMetrics";
import { affectCandidates, affectPrompt, loopSummaryPrompt, rubricPrompt } from "./interviewPrompts";
import { buildLoopReport, loopDelivery, overallScore } from "./interviewReport";
import { completeRound, finishLoop } from "./interviewState";
import { writeReportNote } from "./interviewNote";
import { rubricKeys, rubricLabel, type AffectSample, type Loop, type Round, type RoundScore } from "./interviewTypes";
import { validateAffect, validateLoopSummary, validateRubric, type LoopSummaryOutput, type Validation } from "./interviewValidate";

export { askValidated, claudeAsk, extractJson };

export type AnalysisStep = "delivery" | "affect" | "rubric" | "report";
export type AnalysisStatus = { status: "idle" | "running" | "done" | "failed"; step: AnalysisStep | null; error: string | null };

export type AnalyzeDeps = {
  /** One Claude call: the whole prompt in, the raw answer text out. Throws when Claude cannot be run. */
  ask: (prompt: string) => Promise<string>;
  store: Pick<Store, "readLoop" | "writeLoop">;
  now: () => string;
  /** Writes the report note; returns its path, or null when the setting is off. */
  writeNote: (loop: Loop) => string | null;
  model: string;
};

// ---------------------------------------------------------------------------------------------------------
// Steps

/** Applies `fn` to one round of the stored loop in one go (read, change, write with nothing awaited in between). */
function updateRound(deps: AnalyzeDeps, n: number, i: number, fn: (r: Round) => Round, complete = false): Loop | null {
  const loop = deps.store.readLoop(n);
  if (!loop || !loop.rounds.some((r) => r.i === i)) return null;
  let next: Loop = { ...loop, rounds: loop.rounds.map((r) => (r.i === i ? fn(r) : r)) };
  if (complete) {
    const done = completeRound(next, i);
    if (done.ok) next = done.value;
  }
  deps.store.writeLoop(next);
  return next;
}

const brief = (errors: string[]) => errors.slice(0, 2).join("; ").slice(0, 240);

/** Delivery, affect and rubric for one finished round. Returns the reasons that parts failed, empty when all went well. */
export async function analyzeRound(deps: AnalyzeDeps, n: number, i: number, onStep: (s: AnalysisStep) => void = () => undefined): Promise<string[]> {
  const stored = deps.store.readLoop(n);
  const first = stored?.rounds.find((r) => r.i === i);
  if (!first) return [`There is no round ${i + 1}.`];
  const job = stored?.job ?? null;
  const failures: string[] = [];

  onStep("delivery");
  const metrics = deliveryMetrics(first.turns);
  updateRound(deps, n, i, (r) => ({ ...r, metrics, analysis: "running", analysisError: undefined }));

  const mine = first.turns.filter((t) => t.who === "me");
  if (mine.length === 0) {
    updateRound(deps, n, i, (r) => ({ ...r, affect: [], score: null, analysis: "failed", analysisError: "Nothing was said in this round, so there was nothing to analyse." }), true);
    return ["Nothing was said in this round."];
  }

  // emotions
  let affect: AffectSample[] | null = null;
  onStep("affect");
  const candidates = affectCandidates(first.turns);
  const tagged = await askValidated(
    deps,
    (rejected) => affectPrompt({ round: first, turns: first.turns, candidates, rejected }),
    (raw) => validateAffect(raw, candidates),
  );
  if (tagged.ok) {
    const before = new Map(first.affect.map((a) => [a.k, a.override]));
    affect = tagged.value.samples.sort((a, b) => a.k - b.k).map((s) => ({ ...s, override: before.get(s.k) ?? null }));
  } else failures.push(`Emotions: ${brief(tagged.errors)}`);

  // rubric score
  let score: RoundScore | null = null;
  onStep("rubric");
  const scored = await askValidated(
    deps,
    (rejected) => rubricPrompt({ round: first, metrics, job, rejected }),
    (raw) => validateRubric(raw, first.type, first.turns),
  );
  if (scored.ok) {
    const order = rubricKeys(first.type);
    const v = scored.value;
    score = {
      dimensions: [...v.dimensions].sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key)).map((d) => ({ key: d.key, label: rubricLabel(first.type, d.key), score: d.score, evidence: d.evidence, comment: d.comment })),
      overall: v.overall,
      verdict: v.verdict,
      strengths: v.strengths,
      improvements: v.improvements,
      actions: v.actions,
    };
  } else failures.push(`Score: ${brief(scored.errors)}`);

  // keep what came back; a part that failed keeps whatever the round had before (a re-analysis never wipes a good result)
  updateRound(
    deps,
    n,
    i,
    (r) => ({ ...r, affect: affect ?? r.affect, score: score ?? r.score, analysis: failures.length ? "failed" : "done", analysisError: failures.length ? failures.join(" ") : undefined }),
    true,
  );
  return failures;
}

/** The loop report and its note, once every round has been analysed. Does nothing while a round is still to be played or analysed. */
export async function finishReport(deps: AnalyzeDeps, n: number, onStep: (s: AnalysisStep) => void = () => undefined): Promise<boolean> {
  const loop = deps.store.readLoop(n);
  if (!loop) return false;
  const open = loop.rounds.some((r) => r.status !== "done" && r.status !== "skipped");
  if (open || (loop.status !== "analyzing" && loop.status !== "done")) return false;

  onStep("report");
  const rounds = [...loop.rounds].sort((a, b) => a.i - b.i);
  const delivery = loopDelivery(rounds);
  const overall = overallScore(rounds);
  let summary: LoopSummaryOutput | null = null;
  if (rounds.some((r) => r.score)) {
    const res = await askValidated(
      deps,
      (rejected) => loopSummaryPrompt({ rounds, delivery, overall, job: loop.job ?? null, rejected }),
      (raw) => validateLoopSummary(raw, rounds.map((r) => r.turns)),
    );
    if (res.ok) summary = res.value as LoopSummaryOutput;
  }

  const latest = deps.store.readLoop(n) ?? loop; // an emotion may have been corrected while the summary was written
  const report = buildLoopReport({ rounds: latest.rounds, summary, model: deps.model, now: deps.now() });
  let next: Loop = { ...latest, report };
  if (latest.status === "analyzing") {
    const done = finishLoop(next, deps.now());
    if (done.ok) next = done.value;
  }
  deps.store.writeLoop(next);
  deps.writeNote(next);
  return true;
}

/**
 * The whole job. `target`: a round number (after it ended, or Re-analyse on a round), `null` for every round of the loop,
 * `"waiting"` for the rounds not analysed yet (a job the server lost), or undefined for just the report. Returns the reasons that something failed.
 */
export async function analyzeLoop(deps: AnalyzeDeps, n: number, target: number | null | "waiting" | undefined, onStep: (s: AnalysisStep) => void = () => undefined): Promise<string[]> {
  const failures: string[] = [];
  const loop = deps.store.readLoop(n);
  if (!loop) return ["There is no such interview."];
  const rounds = typeof target === "number" ? [target] : target === "waiting" ? loop.rounds.filter((r) => r.status === "break").map((r) => r.i) : target === null ? loop.rounds.filter((r) => r.status !== "skipped" && r.status !== "pending" && r.status !== "live").map((r) => r.i) : [];
  for (const i of rounds) failures.push(...(await analyzeRound(deps, n, i, onStep)));
  await finishReport(deps, n, onStep);
  return failures;
}

// ---------------------------------------------------------------------------------------------------------
// Running in the background: one job at a time per loop, status for polling

type Entry = { status: AnalysisStatus; chain: Promise<void>; queued: number };
const registry = ((globalThis as unknown as { __interviewAnalysis?: Map<number, Entry> }).__interviewAnalysis ??= new Map<number, Entry>());

export function analysisStatus(n: number): AnalysisStatus {
  return registry.get(n)?.status ?? { status: "idle", step: null, error: null };
}

const ANALYST = "You are a careful interview analyst. Follow the user's instructions exactly and reply with the single JSON object they ask for, nothing else.";

export const realDeps = (): AnalyzeDeps => ({ ask: (prompt) => claudeAsk(prompt, { system: ANALYST }), store: realStore, now: () => new Date().toISOString(), writeNote: (l) => writeReportNote(l), model: MODEL });

/** Queues a job and returns at once; poll `analysisStatus`. */
export function startAnalysis(n: number, target: number | null | "waiting" | undefined, deps: AnalyzeDeps = realDeps()): AnalysisStatus {
  const entry = registry.get(n) ?? { status: { status: "idle", step: null, error: null } as AnalysisStatus, chain: Promise.resolve(), queued: 0 };
  registry.set(n, entry);
  entry.queued++;
  entry.status = { status: "running", step: null, error: null };
  const onStep = (step: AnalysisStep) => {
    entry.status = { status: "running", step, error: null };
  };
  entry.chain = entry.chain
    .then(() => analyzeLoop(deps, n, target, onStep))
    .then(
      (failures) => ({ failed: failures.length > 0, error: failures.length ? failures.join(" ") : null }),
      (e: Error) => ({ failed: true, error: e.message }),
    )
    .then((outcome) => {
      entry.queued--;
      if (entry.queued === 0) entry.status = { status: outcome.failed ? "failed" : "done", step: null, error: outcome.error }; // the last job of the queue tells how it ended
    });
  return entry.status;
}
