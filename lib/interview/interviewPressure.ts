// The surprise question: once in a technical round the interviewer switches the subject without warning, usually to
// SQL or MySQL, to see how the candidate behaves when the subject changes under time pressure. Claude writes the question
// itself every time; this module only says which AREA to aim at and WHEN, so it is not the same one round after round.
// Pure (used by lib/interview/interviewPrompts.ts).

/** Subjects for the surprise question. MySQL and SQL come first and make up more than half, because that is what is practised most. */
export const PRESSURE_AREAS: readonly string[] = [
  "MySQL indexing: the order of a composite index, covering indexes, why a query ignores an index",
  "MySQL query tuning: reading EXPLAIN, a slow query on a big table, a join against a subquery",
  "MySQL transactions: isolation levels, dirty, non-repeatable and phantom reads, what a long transaction does",
  "MySQL locking: row and gap locks, how a deadlock happens and how to avoid it",
  "SQL correctness: GROUP BY and HAVING, NULL traps, window functions, finding duplicates, the top few rows per group",
  "MySQL at scale: paginating a huge table, the N+1 query problem, replication lag, changing a big table without downtime",
  "MySQL schema design: keys, normalising against denormalising, choosing column types",
  "caching: what to cache, invalidation, a stampede after an expiry",
  "HTTP and REST: idempotency, retries, which status code to return",
  "concurrency: a race condition, locks against atomics, sizing a thread pool",
  "Java and Spring: how a transaction works through a proxy, bean scopes, what a garbage collection pause means",
  "Docker and Linux: a container that keeps restarting, a port already in use, finding the cause in the logs",
  "debugging: something that only fails in production and cannot be reproduced locally",
];

/** A small stable number from text, so the same round always gets the same area (a restart of the interviewer does not change it). */
export function seedOf(text: string): number {
  let h = 5381;
  for (const ch of text) h = ((h << 5) + h + (ch.codePointAt(0) ?? 0)) >>> 0;
  return h;
}

/** The area this round should aim its surprise question at. It varies from round to round because the rounds' notes differ. */
export const pressureArea = (seed: string): string => PRESSURE_AREAS[seedOf(seed) % PRESSURE_AREAS.length];

/** When it may be asked: between a third and two thirds of the way through the time box, so the main task has time before and after. */
export function pressureWindow(timeBoxMin: number): { from: number; to: number } {
  const from = Math.max(2, Math.round(timeBoxMin / 3));
  return { from, to: Math.max(from + 1, Math.round((timeBoxMin * 2) / 3)) };
}
