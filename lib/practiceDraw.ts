// The random draw behind every practice session (pure: no files, no network, so it is testable and the script can import it).
//
// Why it exists: asked to "mix categories", an LLM picks what it already likes, so the same few patterns, the same eight
// SQL ideas and the same customers-and-orders tables came back every session. The draw takes that choice away from it:
// code, with a seed, decides what each row is about, leaning on whatever past sessions used least, so across sessions every
// pattern and every kind of query comes round again, and no row is ever one the user has had.
//
//   DSA    each row gets a PATTERN and a real LeetCode problem of that pattern (plus alternates if the pick turns out premium or solved)
//   MySQL  each row gets a SQL CONCEPT (a kind of query) and a SETTING (the industry the tables come from)
//   LLD/HLD each row gets a SETTING
//
// No relative runtime imports here: scripts/practice-tools.mjs loads this file straight with Node.

export type Level = "Easy" | "Medium" | "Hard";
export type CeilingName = "easy" | "medium" | "hard";
export type Rng = () => number;
export type DrawKind = "dsa" | "mysql" | "lld" | "hld";

export const LEVELS: Level[] = ["Easy", "Medium", "Hard"];
export const LEVEL_RANK: Record<Level, number> = { Easy: 0, Medium: 1, Hard: 2 };

/* ----------------------------------- randomness ----------------------------------- */

/** A small seeded generator (mulberry32): the same seed always gives the same draw, so a job can run the tool twice and get one answer. */
export function makeRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** One item at random, each with its own weight; null when there is nothing to pick. */
export function weightedPick<T>(items: T[], weight: (t: T) => number, rng: Rng): T | null {
  const w = items.map((t) => Math.max(0, weight(t)));
  const total = w.reduce((a, b) => a + b, 0);
  if (!items.length || total <= 0) return items.length ? items[Math.floor(rng() * items.length)] : null;
  let at = rng() * total;
  for (let i = 0; i < items.length; i++) {
    at -= w[i];
    if (at < 0) return items[i];
  }
  return items[items.length - 1];
}

/** Whatever was used least is the most likely: 1, 1/4, 1/9 ... for 0, 1, 2 ... earlier uses. */
export const leastUsed = (uses: number) => 1 / (1 + uses) ** 2;

/* --------------------------------------- levels --------------------------------------- */

/**
 * The easy-to-hard ramp of a session: 5 rows are Easy, Medium, Medium, Medium, Hard (3, 4, 5, 6, 8 points). A Hard needs five rows
 * (four rows get one too), an Easy is about a quarter of the set, and a chosen ceiling takes the Hards (or the Mediums) away.
 */
export function rampLevels(count: number, ceiling: CeilingName = "hard"): Level[] {
  if (ceiling === "easy") return Array(count).fill("Easy");
  if (count <= 1) return ["Medium"];
  const easy = Math.max(1, Math.round(count * 0.25));
  const hard = ceiling === "hard" ? (count >= 5 ? Math.max(1, Math.round(count * 0.2)) : count === 4 ? 1 : 0) : 0;
  return [...Array<Level>(easy).fill("Easy"), ...Array<Level>(count - easy - hard).fill("Medium"), ...Array<Level>(hard).fill("Hard")];
}

/* ------------------------------------ DSA: patterns ------------------------------------ */

type TagRule = { all?: string[]; any?: string[] };

/**
 * LeetCode topic tags -> the app's pattern names, most specific first: a problem belongs to the FIRST rule it matches, so each
 * problem lands in one pattern. Intervals and Cyclic Sort have no LeetCode tag: they are drawn from the app's own list only.
 */
export const PATTERN_RULES: [string, TagRule][] = [
  ["Segment Tree & Fenwick", { any: ["segment-tree", "binary-indexed-tree"] }],
  ["Trie", { any: ["trie"] }],
  ["Graphs – Union-Find", { any: ["union-find"] }],
  ["Graphs – Topological Sort", { any: ["topological-sort"] }],
  ["Graphs – Shortest Path", { any: ["shortest-path"] }],
  ["Concurrency (Threads)", { any: ["concurrency"] }],
  ["Randomized & Sampling", { any: ["randomized", "reservoir-sampling", "rejection-sampling"] }],
  ["Design & OOD", { any: ["design"] }],
  ["Fast & Slow Pointers", { all: ["linked-list", "two-pointers"] }],
  ["Sliding Window", { any: ["sliding-window"] }],
  ["Prefix Sum", { any: ["prefix-sum"] }],
  ["Two Pointers", { any: ["two-pointers"] }],
  ["Stack", { any: ["stack", "monotonic-stack"] }],
  ["Heap / Priority Queue", { any: ["heap-priority-queue"] }],
  ["Binary Search", { any: ["binary-search"] }],
  ["Backtracking", { any: ["backtracking"] }],
  ["Dynamic Programming – 2D", { all: ["dynamic-programming", "matrix"] }],
  ["Dynamic Programming – 1D", { any: ["dynamic-programming"] }],
  ["Trees – BFS", { all: ["tree", "breadth-first-search"] }],
  ["Trees – DFS", { any: ["tree", "binary-tree", "binary-search-tree"] }],
  ["Linked List", { any: ["linked-list"] }],
  ["Graphs – Traversal", { any: ["graph", "depth-first-search", "breadth-first-search"] }],
  ["Greedy", { any: ["greedy"] }],
  ["Bit Manipulation", { any: ["bit-manipulation"] }],
  ["Divide & Conquer", { any: ["divide-and-conquer"] }],
  ["Math & Number Theory", { any: ["math", "number-theory"] }],
  ["Geometry & Spatial", { any: ["geometry"] }],
  ["Matrix / Simulation", { any: ["matrix", "simulation"] }],
  ["Sorting", { any: ["sorting"] }],
  ["Strings & Parsing", { any: ["string"] }],
  ["Hashing / Hash Map", { any: ["hash-table"] }],
];

export function patternOf(tags: string[]): string | null {
  const has = new Set(tags);
  for (const [name, r] of PATTERN_RULES) if ((r.all ?? []).every((t) => has.has(t)) && (!r.any || r.any.some((t) => has.has(t))) && (r.all || r.any)) return name;
  return null;
}

/** One entry of LeetCode's public problem list (the script keeps a copy in data/leetcode-catalogue.json). */
export type CatalogueEntry = { id: number; slug: string; title: string; level: Level; paid: boolean; likes: number; tags: string[] };
export type Curated = { number: number; slug: string; title: string; level: Level; pattern: string };
export type DsaCandidate = Curated & { curated: boolean; likes?: number };
export type DsaSlot = { q: string; level: Level; pattern: string; picks: DsaCandidate[] };

/**
 * How often a pattern is drawn next to the others when all were used equally: the ones every interview asks come round more
 * often than a Fenwick tree or a geometry sweep (which still do come, just not every session).
 */
export const PATTERN_WEIGHT: Record<string, number> = {
  "Segment Tree & Fenwick": 0.7, "Geometry & Spatial": 0.7, "Randomized & Sampling": 0.7, "Concurrency (Threads)": 0.7, "Divide & Conquer": 0.7, "Cyclic Sort": 0.7,
  "Fast & Slow Pointers": 1.5, "Graphs – Shortest Path": 1.5, Trie: 1.5, "Bit Manipulation": 1.5, "Matrix / Simulation": 1.5, "Math & Number Theory": 1.5, "Strings & Parsing": 1.5, Sorting: 1.5, "Design & OOD": 1.5,
};
const patternWeight = (p: string) => PATTERN_WEIGHT[p] ?? 2.5;

/** Outside the app's own list only problems people actually like are drawn: no obscure contest leftovers. */
export const MIN_LIKES = 1000;

/**
 * Every problem a session may use: the app's own list first (its pattern is the one the Problems page shows), then LeetCode's whole
 * list for the patterns the app's list has run dry on. Never a premium problem (when the list is known), a solved one, or one a
 * past session used.
 */
export function buildCandidates(o: { curated: Curated[]; catalogue: CatalogueEntry[] | null; exclude: Set<number>; minLikes?: number }): DsaCandidate[] {
  const paid = new Set((o.catalogue ?? []).filter((q) => q.paid).map((q) => q.id));
  const out = new Map<number, DsaCandidate>();
  for (const c of o.curated) if (!o.exclude.has(c.number) && !paid.has(c.number)) out.set(c.number, { ...c, curated: true });
  for (const q of o.catalogue ?? []) {
    if (q.paid || o.exclude.has(q.id) || out.has(q.id) || q.likes < (o.minLikes ?? MIN_LIKES)) continue;
    const pattern = patternOf(q.tags);
    if (pattern) out.set(q.id, { number: q.id, slug: q.slug, title: q.title, level: q.level, pattern, curated: false, likes: q.likes });
  }
  return [...out.values()];
}

/**
 * The slots of a DSA session. Every slot has a level (the ramp), a pattern (drawn, leaning on the least used) and a pick plus
 * alternates from that pattern and level. Up to 8 rows never share a pattern, beyond that at most 2 do (more only when a named
 * category leaves no choice).
 */
export function drawDsa(o: { count: number; ceiling: CeilingName; candidates: DsaCandidate[]; usage: Record<string, number>; rng: Rng; patterns?: string[]; alternates?: number }): DsaSlot[] {
  const levels = rampLevels(o.count, o.ceiling);
  const by = new Map<string, DsaCandidate[]>();
  for (const c of o.candidates) {
    if (o.patterns && !o.patterns.includes(c.pattern)) continue;
    const k = `${c.pattern}|${c.level}`;
    by.set(k, [...(by.get(k) ?? []), c]);
  }
  const patterns = [...new Set(o.candidates.filter((c) => !o.patterns || o.patterns.includes(c.pattern)).map((c) => c.pattern))];
  const cap = Math.max(o.count <= 8 ? 1 : 2, Math.ceil(o.count / Math.max(1, patterns.length)));
  const rows = new Map<string, number>();
  const used = new Set<number>();
  const slots: DsaSlot[] = [];
  const order = levels.map((_, i) => i).sort((a, b) => LEVEL_RANK[levels[b]] - LEVEL_RANK[levels[a]] || a - b); // the scarce levels choose first

  for (const i of order) {
    for (let r = LEVEL_RANK[levels[i]]; r >= 0; r--) {
      const level = LEVELS[r]; // a level with nothing left falls back to an easier one, never a harder one
      const free = patterns.filter((p) => (by.get(`${p}|${level}`) ?? []).some((c) => !used.has(c.number)));
      const fresh = free.filter((p) => (rows.get(p) ?? 0) < cap);
      const pattern = weightedPick(fresh.length ? fresh : free, (p) => patternWeight(p) * leastUsed((o.usage[p] ?? 0) + (rows.get(p) ?? 0)), o.rng);
      if (!pattern) continue;
      const bag = (by.get(`${pattern}|${level}`) ?? []).filter((c) => !used.has(c.number));
      const picks: DsaCandidate[] = [];
      while (picks.length < 1 + (o.alternates ?? 2) && bag.length) {
        // the app's own list first (it is the one the Problems page tracks), then the well-liked ones of LeetCode's list
        const c = weightedPick(bag, (x) => (x.curated ? 4 : Math.min(4, Math.max(1, (x.likes ?? 0) / 1500))), o.rng)!;
        bag.splice(bag.indexOf(c), 1);
        picks.push(c);
        used.add(c.number);
      }
      rows.set(pattern, (rows.get(pattern) ?? 0) + 1);
      slots.push({ q: "", level, pattern, picks });
      break;
    }
  }
  slots.sort((a, b) => LEVEL_RANK[a.level] - LEVEL_RANK[b.level]);
  return slots.map((s, i) => ({ ...s, q: `Q${i + 1}` }));
}

/* ------------------------------------- settings ------------------------------------- */

/** The worlds a task or a design problem can live in: so the tables are not always customers and orders, and the systems not always the first that comes to mind. */
export const DOMAINS = [
  "retail and e-commerce", "banking and payments", "hospitals and clinics", "pharmacies", "parcel delivery and couriers", "airlines and airports",
  "railways and long-distance buses", "hotels and short-term rentals", "restaurants and food delivery", "online courses and schools", "libraries and bookshops",
  "sports leagues and tournaments", "video games and esports", "music and video streaming", "social networks and forums", "messaging and email",
  "ride hailing and taxis", "parking and city services", "electricity, water and gas utilities", "telecom and mobile plans", "farms and agriculture",
  "factories and manufacturing", "warehouses and inventory", "real estate and property management", "insurance claims", "government permits and licences",
  "charities and donations", "event ticketing and festivals", "gyms and fitness apps", "travel and tour booking", "car rental and fleet management",
  "building and construction sites", "newsrooms and publishing", "recruiting and HR", "law firms and contracts", "weather and sensor networks",
  "museums and galleries", "veterinary clinics and pet care", "cinemas and theatres", "shipping ports and cargo", "banks' loans and credit scoring",
  "mining and oil rigs", "photography and design studios", "supermarkets and loyalty cards", "universities and research labs", "crowdfunding and marketplaces",
];

/** `count` different settings, the ones used least lately most likely. */
export function drawDomains(count: number, usage: Record<string, number>, rng: Rng): string[] {
  const left = [...DOMAINS];
  const out: string[] = [];
  while (out.length < count && left.length) {
    const d = weightedPick(left, (x) => leastUsed(usage[x] ?? 0), rng)!;
    left.splice(left.indexOf(d), 1);
    out.push(d);
  }
  return out;
}

/* -------------------------------------- MySQL: concepts -------------------------------------- */

type SqlTest = RegExp | ((sql: string) => boolean);
/**
 * `sig` is TIGHT: it only fits a query that is really about the concept, so a past task counts for the right one when working out
 * which ideas were used least. `loose` is what `check` accepts for a drawn row (the tight test or this one), so a good task built
 * around the concept in another way is never refused over a spelling.
 */
export type SqlConcept = { id: string; label: string; brief: string; levels: Level[]; sig: SqlTest; loose?: SqlTest };

const E: Level[] = ["Easy"], EM: Level[] = ["Easy", "Medium"], M: Level[] = ["Medium"], MH: Level[] = ["Medium", "Hard"], H: Level[] = ["Hard"];
const selfJoin = (s: string) => {
  const t = [...s.matchAll(/\b(?:from|join)\s+(\w+)/g)].map((m) => m[1]);
  return t.length !== new Set(t).size;
};
const count = (s: string, re: RegExp) => s.match(re)?.length ?? 0;

/**
 * Kinds of query a MySQL interview asks. Most specific first: `primaryConcept` takes the first that fits a reference query.
 * The tests run on `normalizeSql` output: lower case, no comments, string contents emptied.
 */
export const SQL_CONCEPTS: SqlConcept[] = [
  { id: "recursive-cte", label: "recursive query", brief: "walk a hierarchy of unknown depth, or build a series", levels: MH, sig: /with\s+recursive/ },
  { id: "relational-division", label: "has every item of a set", brief: "entities that have ALL of a required set, not just some", levels: MH, sig: /having\s+count\s*\([^)]*\)\s*=\s*\(\s*select|not\s+exists[\s\S]*not\s+exists/, loose: /having\s+count\s*\([^)]*\)\s*=/ },
  { id: "sessionization", label: "sessions from event gaps", brief: "split a stream of events into sessions wherever the pause is long", levels: H, sig: (s) => /\b(lag|lead)\s*\(/.test(s) && /\bsum\s*\([^)]*\)\s*over/.test(s), loose: /\b(lag|lead)\s*\(|timestampdiff|datediff|time_to_sec/ },
  { id: "gaps-and-islands", label: "unbroken streaks", brief: "runs of consecutive days, ids or months, and their length", levels: H, sig: (s) => /\b(row_number|dense_rank)\s*\(/.test(s) && /\bgroup\s+by\b/.test(s) && /date_sub|datediff|interval|-\s*\(?\s*(row_number|dense_rank|rn|rnk|seq)\b|\b(rn|rnk|seq)\s*-|\w+\s*-\s*row_number/.test(s), loose: /\b(row_number|dense_rank|rank|lag|lead)\s*\(|not\s+exists|datediff|date_sub|interval/ },
  { id: "cohort-retention", label: "cohorts and retention", brief: "group people by when they first appeared and measure what they did later", levels: H, sig: (s) => /\bmin\s*\(/.test(s) && /period_diff|timestampdiff|datediff|date_format|\bmonth\s*\(/.test(s) && /\bjoin\b/.test(s), loose: /\bmin\s*\(|period_diff|timestampdiff|datediff|first_value/ },
  { id: "median-percentile", label: "median or percentile", brief: "the middle value or a percentile, per group", levels: H, sig: (s) => /\b(row_number|percent_rank|cume_dist|ntile)\s*\(/.test(s) && /count\s*\([^)]*\)\s*over|\/\s*2|percent_rank|cume_dist|ntile/.test(s), loose: /\b(row_number|percent_rank|cume_dist|ntile)\s*\(|\boffset\b/ },
  { id: "funnel", label: "funnel between steps", brief: "how many people drop out between step one and the next", levels: H, sig: (s) => count(s, /count\s*\(\s*distinct/g) >= 2 && /\/|\bround\s*\(/.test(s), loose: /count\s*\(\s*distinct|\bcase\b/ },
  { id: "interval-overlap", label: "overlapping ranges", brief: "bookings, shifts or periods that overlap or clash", levels: MH, sig: /\w+\.\w+\s*<=?\s*\w+\.\w+[\s\S]{0,120}\w+\.\w+\s*>=?\s*\w+\.\w+/, loose: /\bbetween\b|\b(greatest|least)\s*\(/ },
  { id: "moving-window", label: "rolling window", brief: "an average or total over the last few rows or days", levels: MH, sig: (s) => /(rows|range)\s+between/.test(s) && !/(rows|range)\s+between\s+unbounded\s+preceding\s+and\s+current\s+row/.test(s), loose: /interval\s+\d+\s+(day|week|month)|\b(avg|sum)\s*\([^)]*\)\s*over/ },
  { id: "point-in-time", label: "value as of a date", brief: "the price, plan or status that applied on a given day, from a history table", levels: MH, sig: (s) => /<=/.test(s) && /\b(max|min|row_number|lead)\s*\(/.test(s) && /effective|valid|as_of|history|from_date|start_date|since/.test(s), loose: /<=|\b(row_number|rank|lead|lag|max|min)\s*\(/ },
  { id: "date-series-fill", label: "rows for empty days or months", brief: "a row for every day or month, including the ones with no data", levels: MH, sig: /with\s+recursive|(from|join)\s+(calendar\w*|dates?|months?|days?|numbers|series|dim_date|seq\w*)\b/, loose: /\bleft\s+join\b|\bunion\s+all\b/ },
  { id: "multi-table-join", label: "four or more tables", brief: "one question answered across a chain of four or more tables", levels: MH, sig: (s) => count(s, /\bjoin\b/g) >= 3 },
  { id: "top-n-per-group", label: "top rows of each group", brief: "the best one, two or three rows inside each group, ties included", levels: M, sig: /\b(row_number|rank|dense_rank)\s*\(\s*\)\s*over\s*\(\s*partition\s+by/, loose: /\b(row_number|rank|dense_rank)\s*\(|\blimit\b|count\s*\([^)]*\)\s*<=?\s*\d/ },
  { id: "previous-row", label: "compare with the previous row", brief: "each row against the one before or after it", levels: M, sig: /\b(lag|lead)\s*\(|\bid\s*[-+]\s*1\b/, loose: /interval\s+1\s+(day|month)|date_add|date_sub|datediff/ },
  { id: "running-total", label: "cumulative total", brief: "a running total or count in order", levels: M, sig: /\b(sum|count|avg)\s*\([^)]*\)\s*over\s*\(\s*(partition\s+by[^)]*)?order\s+by/, loose: /\bon\b[^;]*<=/ },
  { id: "percent-of-total", label: "share of a total", brief: "each row's share of its group or of the grand total", levels: M, sig: /\bover\s*\(\s*(partition\s+by[^)]*)?\)|\/\s*\(\s*select/, loose: (s) => /\//.test(s) && /\b(sum|count)\s*\(/.test(s) },
  { id: "first-event", label: "first or second event", brief: "the first (or second) thing that happened per person, and what came with it", levels: M, sig: /\b(first_value|nth_value)\s*\(|\brn?\s*=\s*[12]\b|\bmin\s*\(\s*\w*\.?\w*(date|time|ts|at)\w*\s*\)/, loose: /\b(row_number|first_value|nth_value)\s*\(|\bmin\s*\(/ },
  { id: "pairs", label: "pairs of rows", brief: "pairs from one table that satisfy a relation, each pair once", levels: M, sig: /\b\w+\.\w+\s*<\s*\w+\.\w+/, loose: selfJoin },
  { id: "correlated-subquery", label: "against the group's own aggregate", brief: "each row compared with an aggregate of its own group", levels: M, sig: /\(\s*select\b[^()]*\bwhere\b[^()]*\w+\.\w+/, loose: /\(\s*select\b[\s\S]*\bwhere\b/ },
  { id: "json-fields", label: "values inside JSON", brief: "values stored in a JSON column", levels: M, sig: /\bjson_\w+\s*\(|->>?\s*''/ },
  { id: "ranking-with-ties", label: "ranks with ties", brief: "ranks where ties share a place, with or without gaps", levels: EM, sig: /\b(rank|dense_rank|ntile|percent_rank)\s*\(/, loose: /\brow_number\s*\(/ },
  { id: "latest-record", label: "current record per entity", brief: "the latest version of each record, the rest being history", levels: EM, sig: /\bfirst_value\s*\(|\bmax\s*\(\s*\w*\.?\w*(date|time|ts|at|id|version)\w*\s*\)/, loose: /\b(row_number|rank|dense_rank)\s*\(|\b(max|min)\s*\(/ },
  { id: "nth-highest", label: "Nth highest value", brief: "the Nth distinct value, with a sensible answer when it does not exist", levels: EM, sig: /\bdense_rank\s*\(|\boffset\b|\blimit\s+\d+\s*,\s*\d+/, loose: /\blimit\b/ },
  { id: "self-join", label: "rows related to rows of the same table", brief: "managers and reports, referrals, parents and children", levels: EM, sig: selfJoin },
  { id: "anti-join", label: "rows with no match", brief: "things that have no related row somewhere else", levels: EM, sig: /\bleft\s+join\b[\s\S]*\bis\s+null\b|not\s+exists|not\s+in\b|\bexcept\b/, loose: /\bis\s+null\b|\bleft\s+join\b/ },
  { id: "conditional-aggregation", label: "measures split by a condition", brief: "several totals side by side, each over its own condition", levels: EM, sig: /\b(sum|count|avg|max|min)\s*\(\s*(case|if)\b/, loose: /\bsum\s*\(\s*\w+(\.\w+)?\s*=/ },
  { id: "histogram-buckets", label: "counts per range", brief: "bucket values into ranges and count each bucket, empty ones included", levels: EM, sig: /\bcase\b[\s\S]*\bwhen\b[\s\S]*(between|<|>)[\s\S]*group\s+by/, loose: /\bcase\b[\s\S]*\bwhen\b|\bfloor\s*\(|\bdiv\b/ },
  { id: "set-operations", label: "combine or compare result sets", brief: "what is in one list and not the other, or in both", levels: EM, sig: /\b(union|intersect|except)\b/ },
  { id: "date-arithmetic", label: "durations and deadlines", brief: "time between events, deadlines, month and week boundaries", levels: EM, sig: /\b(datediff|timestampdiff|date_add|date_sub|date_format|last_day|period_diff|dayofweek|weekday)\s*\(|\binterval\b/, loose: /\b(extract|month|year|week|quarter|day|curdate)\s*\(/ },
  { id: "string-parsing", label: "clean or split text", brief: "tidy, split or search text values", levels: EM, sig: /\b(substring_index|substring|substr|locate|instr|group_concat|trim|replace|lpad|rpad|concat_ws|left|right|char_length|reverse)\s*\(|\bregexp\b|\brlike\b/ },
  { id: "null-handling", label: "missing values", brief: "NULLs that would silently wreck a total, a comparison or a join", levels: EM, sig: /\b(coalesce|ifnull|nullif)\s*\(|<=>/, loose: /\bis\s+(not\s+)?null\b/ },
  { id: "weighted-rate", label: "a rate with the right denominator", brief: "a percentage or average whose denominator is easy to get wrong", levels: EM, sig: /\/\s*(count|sum|avg)\s*\(|\bavg\s*\(\s*(case|if)/, loose: /\/|\bavg\s*\(/ },
  { id: "group-filter", label: "groups that pass a test", brief: "groups kept or dropped by a test on their totals", levels: E, sig: /\bhaving\b/ },
  { id: "distinct-counts", label: "how many different", brief: "how many different things per group, not how many rows", levels: E, sig: /count\s*\(\s*distinct/ },
];

/** The text of a query without comments and string contents, in lower case, so a signature never trips over a word inside a value. */
export const normalizeSql = (sql: string) =>
  // one pass, so a "--" or "/*" inside a string is not taken for a comment, and a quote inside a comment is not taken for a string
  sql.toLowerCase().replace(/'(?:[^'\\]|\\.|'')*'|\/\*[\s\S]*?\*\/|--[^\n]*/g, (m) => (m[0] === "'" ? "''" : " ")).replace(/\s+/g, " ").trim();

const run = (t: SqlTest | undefined, s: string) => (t === undefined ? false : typeof t === "function" ? t(s) : t.test(s));
/** Every concept a reference query can honestly be said to show (the tight or the loose test): what `check` holds a drawn row to. */
export const conceptsOf = (sql: string): string[] => {
  const s = normalizeSql(sql);
  return SQL_CONCEPTS.filter((c) => run(c.sig, s) || run(c.loose, s)).map((c) => c.id);
};
/** The one concept a past task counts as: the most specific whose tight test fits (else the first loose fit), for working out which ideas were used least. */
export const primaryConcept = (sql: string): string | null => {
  const s = normalizeSql(sql);
  return (SQL_CONCEPTS.find((c) => run(c.sig, s)) ?? SQL_CONCEPTS.find((c) => run(c.loose, s)))?.id ?? null;
};
export const conceptById = (id: string) => SQL_CONCEPTS.find((c) => c.id === id);

export type SqlSlot = { q: string; level: Level; concept: string; domain: string };
export type DesignSlot = { q: string; level: Level; domain: string };

export function drawSql(o: { count: number; ceiling: CeilingName; usage: Record<string, number>; domainUsage: Record<string, number>; rng: Rng }): SqlSlot[] {
  const levels = rampLevels(o.count, o.ceiling);
  const domains = drawDomains(o.count, o.domainUsage, o.rng);
  const taken = new Set<string>();
  const order = levels.map((_, i) => i).sort((a, b) => LEVEL_RANK[levels[b]] - LEVEL_RANK[levels[a]] || a - b);
  const slots: Omit<SqlSlot, "q" | "domain">[] = [];
  for (const i of order) {
    const fit = SQL_CONCEPTS.filter((c) => c.levels.includes(levels[i]));
    const fresh = fit.filter((c) => !taken.has(c.id));
    const c = weightedPick(fresh.length ? fresh : fit, (x) => leastUsed(o.usage[x.id] ?? 0), o.rng)!;
    taken.add(c.id);
    slots.push({ level: levels[i], concept: c.id });
  }
  slots.sort((a, b) => LEVEL_RANK[a.level] - LEVEL_RANK[b.level]);
  return slots.map((s, i) => ({ ...s, q: `Q${i + 1}`, domain: domains[i % Math.max(1, domains.length)] }));
}

export function drawDesign(o: { count: number; ceiling: CeilingName; domainUsage: Record<string, number>; rng: Rng }): DesignSlot[] {
  const domains = drawDomains(o.count, o.domainUsage, o.rng);
  return rampLevels(o.count, o.ceiling).map((level, i) => ({ q: `Q${i + 1}`, level, domain: domains[i % Math.max(1, domains.length)] }));
}

/* ----------------------------------- what is kept and shown ----------------------------------- */

export type Draw = { n: number; kind: DrawKind; at: string; seed: number; ceiling: CeilingName; slots: (DsaSlot | SqlSlot | DesignSlot)[] };

/** How many times each setting was drawn in the last few draws, so the next one leans away from them. */
export function domainUsage(history: Draw[], last = 12): Record<string, number> {
  const out: Record<string, number> = {};
  for (const d of [...history].sort((a, b) => a.at.localeCompare(b.at)).slice(-last)) for (const s of d.slots) if ("domain" in s) out[s.domain] = (out[s.domain] ?? 0) + 1;
  return out;
}

/**
 * Rows to slots, as a matching: options[i] are the slots row i may take, and no two rows take the same one (so two rows that
 * could both be Q3's problem are not both accepted). Returns the rows left without a slot; none means the session fits its draw.
 */
export function unmatchedRows(options: number[][]): number[] {
  const owner = new Map<number, number>();
  const take = (row: number, seen: Set<number>): boolean => {
    for (const slot of options[row]) {
      if (seen.has(slot)) continue;
      seen.add(slot);
      const holder = owner.get(slot);
      if (holder === undefined || take(holder, seen)) {
        owner.set(slot, row);
        return true;
      }
    }
    return false;
  };
  return options.map((_, row) => row).filter((row) => !take(row, new Set<number>()));
}

/** The text the tool prints for a draw: `intro` (content/prompts/practice/draw.md) and one block per row. What the LLM builds the session from. */
export function describeDraw(d: Draw, intro: string): string {
  const L: string[] = [intro];
  for (const s of d.slots) {
    if ("picks" in s) {
      const [pick, ...alt] = s.picks;
      L.push(`  ${s.q}  ${s.level.padEnd(6)}  pattern: ${s.pattern}`);
      L.push(`        PICK       ${pick.number} ${pick.title}`);
      if (alt.length) L.push(`        ALTERNATES ${alt.map((a) => `${a.number} ${a.title}`).join("; ")}`);
    } else if ("concept" in s) {
      const c = conceptById(s.concept);
      L.push(`  ${s.q}  ${s.level.padEnd(6)}  concept: ${c?.label ?? s.concept} (${c?.brief ?? ""})`);
      L.push(`        setting: ${s.domain}`);
    } else L.push(`  ${s.q}  ${s.level.padEnd(6)}  setting: ${s.domain}`);
  }
  return L.join("\n");
}
