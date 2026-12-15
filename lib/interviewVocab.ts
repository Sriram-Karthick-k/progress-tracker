// Words the speech recogniser should expect in a round, so "hash map" is not heard as "hash mat" and a project's name is
// spelled as I wrote it. The engine keeps at most 40 hints of 60 characters (voice-service/main.py), so the list is cut
// there; words that belong to the person (project names, stack) come first because no list can guess them.

import type { RoundType } from "./interviewTypes";

export const HINT_MAX = 40;
const HINT_CHARS = 60;

const COMMON = ["time complexity", "space complexity", "trade-off", "edge case"];

export const VOCAB: Record<RoundType, string[]> = {
  dsa: ["hash map", "hash set", "two pointers", "sliding window", "binary search", "DFS", "BFS", "heap", "priority queue", "trie", "union find", "dynamic programming", "memoization", "topological sort", "O of n", "O of n log n", "linked list", "adjacency list", "monotonic stack", "backtracking", "recursion"],
  lld: ["class diagram", "interface", "abstract class", "inheritance", "composition", "polymorphism", "encapsulation", "singleton", "factory", "builder", "observer", "strategy", "decorator", "SOLID", "dependency injection", "enum", "thread safe", "state machine", "design pattern"],
  hld: ["load balancer", "API gateway", "CDN", "cache", "Redis", "Kafka", "message queue", "sharding", "replication", "partitioning", "consistent hashing", "eventual consistency", "CAP theorem", "rate limiter", "microservices", "idempotent", "p99 latency", "throughput", "availability", "write ahead log"],
  final: ["Spring Boot", "microservices", "REST API", "ownership", "stakeholders", "deadline", "trade-off", "mentoring", "on call", "post mortem"],
};

/** The words for a round: mine first (project names, stack), then the round's own, each once, within what the engine keeps. */
export function vocabFor(type: RoundType, mine: string[] = []): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const w of [...mine, ...VOCAB[type], ...COMMON]) {
    const word = w.trim().slice(0, HINT_CHARS);
    const key = word.toLowerCase();
    if (!word || seen.has(key)) continue;
    seen.add(key);
    out.push(word);
    if (out.length === HINT_MAX) break;
  }
  return out;
}
