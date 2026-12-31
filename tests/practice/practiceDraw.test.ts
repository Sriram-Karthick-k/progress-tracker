import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  DOMAINS, LEVELS, LEVEL_RANK, MIN_LIKES, PATTERN_RULES, SQL_CONCEPTS, buildCandidates, conceptsOf, describeDraw, domainUsage, drawDomains, drawDsa, drawDesign, drawSql, makeRng, normalizeSql, patternOf,
  primaryConcept, rampLevels, unmatchedRows, weightedPick, type CatalogueEntry, type Curated, type DsaCandidate, type Draw, type Level,
} from "../../lib/practice/practiceDraw";
import { PATTERN_ORDER } from "../../lib/problems/problems";

/* -------------------------------------- levels and randomness -------------------------------------- */

test("the ramp: 5 rows are Easy, 3 Medium, Hard; a ceiling removes the Hards; the size always matches", () => {
  const word = (n: number, c: "easy" | "medium" | "hard") => rampLevels(n, c).map((l) => l[0]).join("");
  assert.equal(word(5, "hard"), "EMMMH");
  assert.equal(word(4, "hard"), "EMMH");
  assert.equal(word(2, "hard"), "EM");
  assert.equal(word(1, "hard"), "M");
  assert.equal(word(5, "medium"), "EMMMM");
  assert.equal(word(5, "easy"), "EEEEE");
  assert.equal(word(10, "hard"), "EEEMMMMMHH");
  for (let n = 1; n <= 25; n++) for (const c of ["easy", "medium", "hard"] as const) {
    const l = rampLevels(n, c);
    assert.equal(l.length, n);
    assert.ok(l.every((x, i) => i === 0 || LEVEL_RANK[x] >= LEVEL_RANK[l[i - 1]]), "never goes down");
    if (c !== "hard") assert.ok(!l.includes("Hard"));
    if (c === "easy") assert.ok(l.every((x) => x === "Easy"));
  }
});

test("the same seed draws the same, another seed draws something else", () => {
  const a = makeRng(7), b = makeRng(7), c = makeRng(8);
  const xs = Array.from({ length: 5 }, () => a()), ys = Array.from({ length: 5 }, () => b()), zs = Array.from({ length: 5 }, () => c());
  assert.deepEqual(xs, ys);
  assert.notDeepEqual(xs, zs);
  assert.ok(xs.every((x) => x >= 0 && x < 1));
});

test("weightedPick leans on the heavier items and never picks a zero weight", () => {
  const rng = makeRng(1);
  const got: Record<string, number> = { a: 0, b: 0 };
  for (let i = 0; i < 2000; i++) got[weightedPick(["a", "b"], (x) => (x === "a" ? 9 : 1), rng)!]++;
  assert.ok(got.a > got.b * 5, JSON.stringify(got));
  assert.equal(weightedPick(["a", "b"], (x) => (x === "a" ? 0 : 1), makeRng(2)), "b");
  assert.equal(weightedPick<string>([], () => 1, makeRng(2)), null);
});

/* ------------------------------------------ DSA ------------------------------------------ */

const PATS = ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L"];
function fake(): DsaCandidate[] {
  const out: DsaCandidate[] = [];
  let n = 1;
  for (const pattern of PATS) for (const level of LEVELS) for (let i = 0; i < 12; i++, n++) out.push({ number: n, slug: `s${n}`, title: `T${n}`, level, pattern, curated: i % 3 === 0 });
  return out;
}

test("a DSA draw: levels are the ramp, patterns all differ, every row has a pick and alternates of its own pattern and level", () => {
  const slots = drawDsa({ count: 5, ceiling: "hard", candidates: fake(), usage: {}, rng: makeRng(11) });
  assert.deepEqual(slots.map((s) => s.level[0]).join(""), "EMMMH");
  assert.deepEqual(slots.map((s) => s.q), ["Q1", "Q2", "Q3", "Q4", "Q5"]);
  assert.equal(new Set(slots.map((s) => s.pattern)).size, 5, "5 different patterns");
  const numbers = slots.flatMap((s) => s.picks.map((p) => p.number));
  assert.equal(new Set(numbers).size, numbers.length, "no problem twice, picks and alternates included");
  for (const s of slots) {
    assert.equal(s.picks.length, 3, "a pick and two alternates");
    assert.ok(s.picks.every((p) => p.pattern === s.pattern && p.level === s.level));
  }
});

test("up to 8 rows never share a pattern, more than 8 at most 2, a named category raises that only as far as it must", () => {
  const eight = drawDsa({ count: 8, ceiling: "hard", candidates: fake(), usage: {}, rng: makeRng(3) });
  assert.equal(new Set(eight.map((s) => s.pattern)).size, 8);
  const lots = drawDsa({ count: 20, ceiling: "hard", candidates: fake(), usage: {}, rng: makeRng(4) });
  const per: Record<string, number> = {};
  for (const s of lots) per[s.pattern] = (per[s.pattern] ?? 0) + 1;
  assert.ok(Math.max(...Object.values(per)) <= 2, JSON.stringify(per));
  const named = drawDsa({ count: 5, ceiling: "hard", candidates: fake(), usage: {}, rng: makeRng(5), patterns: ["A", "B"] });
  assert.equal(named.length, 5);
  assert.ok(named.every((s) => ["A", "B"].includes(s.pattern)));
  const byPattern = { A: named.filter((s) => s.pattern === "A").length, B: named.filter((s) => s.pattern === "B").length };
  assert.ok(Math.max(byPattern.A, byPattern.B) <= 3, JSON.stringify(byPattern));
});

test("a ceiling is kept, and a level with nothing left falls back to an easier one, never a harder one", () => {
  const med = drawDsa({ count: 6, ceiling: "medium", candidates: fake(), usage: {}, rng: makeRng(6) });
  assert.ok(med.every((s) => s.level !== "Hard"));
  const noHard = fake().filter((c) => c.level !== "Hard");
  const slots = drawDsa({ count: 5, ceiling: "hard", candidates: noHard, usage: {}, rng: makeRng(6) });
  assert.equal(slots.length, 5);
  assert.ok(slots.every((s, i) => i === 0 || LEVEL_RANK[s.level] >= LEVEL_RANK[slots[i - 1].level]), "still easy to hard");
  assert.ok(slots.every((s) => s.level !== "Hard"));
  const few = drawDsa({ count: 5, ceiling: "hard", candidates: fake().slice(0, 4), usage: {}, rng: makeRng(6) });
  assert.ok(few.length <= 4, "not enough problems gives fewer rows, not an error");
  assert.deepEqual(drawDsa({ count: 3, ceiling: "hard", candidates: [], usage: {}, rng: makeRng(1) }), []);
});

test("the draw leans away from what past sessions used and is the same for the same seed", () => {
  const worn = { A: 40, B: 40, C: 40 };
  let wornRows = 0;
  for (let seed = 1; seed <= 100; seed++) wornRows += drawDsa({ count: 1, ceiling: "hard", candidates: fake(), usage: worn, rng: makeRng(seed) }).filter((s) => ["A", "B", "C"].includes(s.pattern)).length;
  assert.ok(wornRows <= 5, `3 of 12 patterns are worn out, yet they came up ${wornRows} times in 100 draws`);
  const one = drawDsa({ count: 5, ceiling: "hard", candidates: fake(), usage: {}, rng: makeRng(99) });
  const two = drawDsa({ count: 5, ceiling: "hard", candidates: fake(), usage: {}, rng: makeRng(99) });
  assert.deepEqual(one, two);
});

test("session after session: no problem twice, every pattern comes round, a pattern never twice inside one session", () => {
  const pool = fake();
  const usage: Record<string, number> = {};
  const used = new Set<number>();
  const seen = new Set<string>();
  for (let s = 0; s < 12; s++) {
    const slots = drawDsa({ count: 5, ceiling: "hard", candidates: pool.filter((c) => !used.has(c.number)), usage, rng: makeRng(100 + s) });
    assert.equal(slots.length, 5);
    assert.equal(new Set(slots.map((x) => x.pattern)).size, 5);
    for (const sl of slots) {
      assert.ok(!used.has(sl.picks[0].number), "a problem from an earlier session came back");
      used.add(sl.picks[0].number);
      usage[sl.pattern] = (usage[sl.pattern] ?? 0) + 1;
      seen.add(sl.pattern);
    }
  }
  assert.equal(seen.size, PATS.length, `all ${PATS.length} patterns came round in 12 sessions, got ${seen.size}`);
  assert.ok(Math.max(...Object.values(usage)) - Math.min(...Object.values(usage)) <= 4, `evenly spread: ${JSON.stringify(usage)}`);
});

/* ------------------------------- where the problems come from ------------------------------- */

const cat = (id: number, tags: string[], over: Partial<CatalogueEntry> = {}): CatalogueEntry => ({ id, slug: `p${id}`, title: `P${id}`, level: "Medium", paid: false, likes: 5000, tags, ...over });
const curatedOf = (number: number, pattern: string): Curated => ({ number, slug: `c${number}`, title: `C${number}`, level: "Easy", pattern });

test("LeetCode tags map to one pattern each, most specific first, and every app pattern is known", () => {
  assert.equal(patternOf(["tree", "breadth-first-search"]), "Trees – BFS");
  assert.equal(patternOf(["tree", "depth-first-search"]), "Trees – DFS");
  assert.equal(patternOf(["linked-list", "two-pointers"]), "Fast & Slow Pointers");
  assert.equal(patternOf(["array", "sliding-window", "hash-table"]), "Sliding Window");
  assert.equal(patternOf(["dynamic-programming", "matrix"]), "Dynamic Programming – 2D");
  assert.equal(patternOf(["dynamic-programming"]), "Dynamic Programming – 1D");
  assert.equal(patternOf(["hash-table", "string"]), "Strings & Parsing");
  assert.equal(patternOf(["array"]), null);
  const named = new Set(PATTERN_RULES.map(([p]) => p));
  const noTag = PATTERN_ORDER.filter((p) => !named.has(p));
  assert.deepEqual(noTag.sort(), ["Cyclic Sort", "Intervals"], "only these two have no LeetCode tag, so they come from the app's own list");
  assert.ok([...named].every((p) => PATTERN_ORDER.includes(p)), "every rule names a real pattern of the app (spelling, dashes)");
});

test("candidates: the app's list first, LeetCode's list for the rest, never premium, solved, used or unloved", () => {
  const out = buildCandidates({
    curated: [curatedOf(1, "Stack"), curatedOf(2, "Stack"), curatedOf(3, "Trie")],
    catalogue: [cat(1, ["stack"]), cat(2, ["stack"], { paid: true }), cat(10, ["trie"]), cat(11, ["trie"], { likes: MIN_LIKES - 1 }), cat(12, ["trie"], { paid: true }), cat(13, ["trie"]), cat(14, ["array"])],
    exclude: new Set([13]),
  });
  const byNumber = Object.fromEntries(out.map((c) => [c.number, c]));
  assert.deepEqual(Object.keys(byNumber).sort(), ["1", "10", "3"]);
  assert.equal(byNumber[1].curated, true, "the app's own entry wins over LeetCode's copy of it");
  assert.equal(byNumber[10].curated, false);
  assert.equal(byNumber[10].pattern, "Trie");
  // without LeetCode's list nothing is known to be premium, so the app's own list is used as it is
  assert.equal(buildCandidates({ curated: [curatedOf(2, "Stack")], catalogue: null, exclude: new Set() }).length, 1);
});

test("unmatchedRows: two rows cannot both take the same slot, and a swap of equal rows is fine", () => {
  assert.deepEqual(unmatchedRows([[0], [1], [2]]), []);
  assert.deepEqual(unmatchedRows([[0, 1], [0, 1]]), []);
  assert.deepEqual(unmatchedRows([[0], [0]]), [1], "both rows only fit slot 0: one has none");
  assert.deepEqual(unmatchedRows([[0, 1], [0]]), [], "row 0 moves to slot 1 so row 1 can have slot 0");
  assert.deepEqual(unmatchedRows([[], [0]]), [0]);
});

/* ----------------------------------------- MySQL ----------------------------------------- */

test("a MySQL draw: a different kind of query and a different setting in every row, each kind fits its level", () => {
  const slots = drawSql({ count: 5, ceiling: "hard", usage: {}, domainUsage: {}, rng: makeRng(21) });
  assert.equal(slots.map((s) => s.level[0]).join(""), "EMMMH");
  assert.equal(new Set(slots.map((s) => s.concept)).size, 5);
  assert.equal(new Set(slots.map((s) => s.domain)).size, 5);
  for (const s of slots) {
    assert.ok(DOMAINS.includes(s.domain));
    assert.ok(SQL_CONCEPTS.find((c) => c.id === s.concept)!.levels.includes(s.level), `${s.concept} cannot be ${s.level}`);
  }
});

test("twelve Easy-only tasks are possible, all different, and the concept table is well formed", () => {
  const easy = drawSql({ count: 12, ceiling: "easy", usage: {}, domainUsage: {}, rng: makeRng(2) });
  assert.equal(new Set(easy.map((s) => s.concept)).size, 12);
  assert.ok(easy.every((s) => s.level === "Easy"));
  assert.equal(new Set(SQL_CONCEPTS.map((c) => c.id)).size, SQL_CONCEPTS.length, "ids are unique");
  for (const level of LEVELS) assert.ok(SQL_CONCEPTS.filter((c) => c.levels.includes(level)).length >= 12, `enough kinds of query for a full ${level} session`);
});

test("MySQL draws lean on unused kinds and settings, and session after session every kind comes round", () => {
  const usage: Record<string, number> = {};
  const dom: Record<string, number> = {};
  const seen = new Set<string>();
  const settings = new Set<string>();
  for (let s = 0; s < 15; s++) {
    const slots = drawSql({ count: 5, ceiling: "hard", usage, domainUsage: dom, rng: makeRng(300 + s) });
    for (const sl of slots) {
      usage[sl.concept] = (usage[sl.concept] ?? 0) + 1;
      dom[sl.domain] = (dom[sl.domain] ?? 0) + 1;
      seen.add(sl.concept);
      settings.add(sl.domain);
    }
  }
  assert.ok(seen.size >= 30, `${seen.size} of ${SQL_CONCEPTS.length} kinds of query in 15 sessions`);
  assert.ok(settings.size >= 40, `${settings.size} of ${DOMAINS.length} settings in 75 rows`);
  // settings used lately are drawn less
  const heavy = Object.fromEntries(DOMAINS.slice(0, 40).map((d) => [d, 30]));
  let old = 0;
  for (let seed = 0; seed < 50; seed++) old += drawDomains(2, heavy, makeRng(seed)).filter((d) => DOMAINS.indexOf(d) < 40).length;
  assert.ok(old <= 12, `${old} of 100 settings were from the worn-out 40`);
});

test("the draw for design problems gives each a setting and the ramp", () => {
  const slots = drawDesign({ count: 4, ceiling: "hard", domainUsage: {}, rng: makeRng(5) });
  assert.equal(slots.map((s) => s.level[0]).join(""), "EMMH");
  assert.equal(new Set(slots.map((s) => s.domain)).size, 4);
});

test("kinds of query are recognised from the reference query, and a past task counts for the one it is about", () => {
  const antiJoin = "SELECT c.name FROM customers c LEFT JOIN orders o ON o.customer_id = c.id WHERE o.id IS NULL";
  assert.equal(primaryConcept(antiJoin), "anti-join");
  assert.equal(primaryConcept("WITH RECURSIVE m AS (SELECT 1 AS n UNION ALL SELECT n + 1 FROM m WHERE n < 12) SELECT * FROM m"), "recursive-cte");
  assert.equal(primaryConcept("SELECT * FROM (SELECT d.name, e.salary, DENSE_RANK() OVER (PARTITION BY d.id ORDER BY e.salary DESC) AS rnk FROM e JOIN d ON d.id = e.dept) x WHERE rnk = 2"), "top-n-per-group");
  assert.equal(primaryConcept("SELECT day, temp - LAG(temp) OVER (ORDER BY day) FROM weather"), "previous-row");
  assert.equal(primaryConcept("SELECT id, SUM(amount) OVER (ORDER BY ts ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) FROM tx"), "running-total", "a running balance is not a rolling window");
  assert.equal(primaryConcept("SELECT id, AVG(v) OVER (ORDER BY ts ROWS BETWEEN 2 PRECEDING AND CURRENT ROW) FROM t"), "moving-window");
  assert.equal(primaryConcept("SELECT a.name, b.name FROM staff a JOIN staff b ON a.manager_id = b.id"), "self-join");
  assert.equal(primaryConcept("SELECT region, COUNT(*) FROM sales GROUP BY region HAVING COUNT(*) > 3"), "group-filter");
  assert.equal(primaryConcept("SELECT 1"), null);
});

test("the check is generous: a drawn kind is accepted when the query shows it in another way, and words inside values never count", () => {
  assert.ok(conceptsOf("SELECT name FROM customers c WHERE NOT EXISTS (SELECT 1 FROM orders o WHERE o.customer_id = c.id)").includes("anti-join"));
  assert.ok(conceptsOf("SELECT a.id FROM t a, t b WHERE a.x = b.x AND a.id < b.id").includes("pairs"));
  assert.ok(!conceptsOf("SELECT name FROM people WHERE note = 'with recursive lag(over) having rank()'").includes("recursive-cte"), "text in a string is not SQL");
  assert.equal(normalizeSql("SELECT 'x -- y' /* c */ , 1 -- tail\nFROM t"), "select '' , 1 from t");
});

/* ----------------------------------------- the print ----------------------------------------- */

test("a draw prints as what to build: the pick and alternates, the kind of query and the setting", () => {
  const dsa: Draw = { n: 3, kind: "dsa", at: "2026-12-20T10:00:00.000Z", seed: 5, ceiling: "hard", slots: drawDsa({ count: 2, ceiling: "hard", candidates: fake(), usage: {}, rng: makeRng(1) }) };
  const text = describeDraw(dsa, "THE INTRO, seed 5.");
  assert.match(text, /^THE INTRO, seed 5\.\n/);
  assert.match(text, /Q1 +Easy +pattern: [A-L]/);
  assert.match(text, /PICK +\d+ T\d+/);
  assert.match(text, /ALTERNATES +\d+ T\d+; \d+ T\d+/);
  const sql: Draw = { ...dsa, kind: "mysql", slots: drawSql({ count: 2, ceiling: "hard", usage: {}, domainUsage: {}, rng: makeRng(1) }) };
  assert.match(describeDraw(sql, "x"), /concept: .+\n +setting: .+/);
  const hist = domainUsage([{ ...sql, at: "2026-12-01T00:00:00.000Z" }, { ...sql, at: "2026-12-02T00:00:00.000Z" }]);
  assert.equal(Object.values(hist).reduce((a, b) => a + b, 0), 4, "two draws of two rows");
});

/* ------------------------------------- the script, offline ------------------------------------- */

const STATEMENT = ["A ferry company runs routes between several islands, and crews are rostered.", "", "- A crew member can work one route a day.", "- A route needs a captain.", "", "What to produce: the classes and interfaces with their responsibilities, a class sketch, and the code of the rostering flow."].join("\n");
const RUBRIC = "Entities: Route, Crew, Roster, Island. Rostering rules sit behind one interface so they can change. Mistakes: one class that does everything, no roster entity, crew modelled as strings. Follow-ups: a captain falls ill at sea; two routes need the same boat.";
function lldNote(n: number, titles: string[]) {
  const pts = [3, 4, 5, 6];
  const levels = ["Easy", "Medium", "Medium", "Medium"];
  const rows = titles.map((t, i) => ({ q: `Q${i + 1}`, title: t, level: levels[i], points: pts[i] }));
  const total = rows.reduce((s, r) => s + r.points, 0);
  return [
    `# ${n}. Practice ${n}: LLD, ${rows.length} design problems, easy to medium`,
    "",
    "| # | Task | Level | Points | Start date | Start time | Status |",
    "|---|---|---|---|---|---|---|",
    ...rows.map((r) => `| ${r.q} | ${r.title} | ${r.level} | ${r.points} | | | Not started |`),
    "",
    `**Practice day: 2026-12-20.** Time box: ${30 * rows.length} minutes in total, ${total} points.`,
    "",
    ...rows.flatMap((r) => [`## ${r.q}. ${r.title}`, "", STATEMENT, "", `<!-- rubric\n${RUBRIC}\n-->`, ""]),
  ].join("\n");
}

function script(args: string[], dir: string, extra: Record<string, string> = {}) {
  const r = spawnSync(process.execPath, ["scripts/practice-tools.mjs", ...args], {
    cwd: process.cwd(),
    env: { ...process.env, PRACTICE_NOTES_DIR: dir, PRACTICE_DRAW_FILE: path.join(dir, "draws.json"), PRACTICE_CATALOGUE_FILE: path.join(dir, "none.json"), ...extra },
    encoding: "utf8",
    timeout: 90_000,
  });
  return { code: r.status, out: `${r.stdout}${r.stderr}` };
}
const withDir = <T>(f: (dir: string) => T): T => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "draw-"));
  try {
    return f(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
};

test("pool makes the draw, saves it for the next number and prints it; the same seed prints the same", () =>
  withDir((dir) => {
    const a = script(["pool", "--kind", "lld", "--count", "3", "--seed", "5"], dir);
    assert.equal(a.code, 0, a.out);
    assert.match(a.out, /NEXT PRACTICE NUMBER: 1 /);
    assert.equal((a.out.match(/^\s+Q\d +(Easy|Medium|Hard) +setting: .+$/gm) ?? []).length, 3);
    const saved = JSON.parse(fs.readFileSync(path.join(dir, "draws.json"), "utf8")) as Draw[];
    assert.equal(saved.length, 1);
    assert.deepEqual([saved[0].n, saved[0].kind, saved[0].slots.length], [1, "lld", 3]);
    const again = script(["pool", "--kind", "lld", "--count", "3", "--seed", "5"], dir);
    assert.equal(again.out.slice(again.out.indexOf("THIS SESSION")), a.out.slice(a.out.indexOf("THIS SESSION")));
    assert.equal((JSON.parse(fs.readFileSync(path.join(dir, "draws.json"), "utf8")) as Draw[]).length, 1, "the same number keeps one draw");
  }));

test("pool for MySQL honours the chosen difficulty, and refuses a size that is too big or a kind it does not know", () =>
  withDir((dir) => {
    const easy = script(["pool", "--kind", "mysql", "--count", "4", "--difficulty", "easy", "--seed", "9"], dir);
    assert.equal(easy.code, 0, easy.out);
    assert.equal((easy.out.match(/^\s+Q\d +Easy +concept: /gm) ?? []).length, 4);
    assert.equal(script(["pool", "--kind", "hld", "--count", "9"], dir).code, 1);
    assert.equal(script(["pool", "--kind", "chess", "--count", "2"], dir).code, 1);
    assert.match(script(["pool"], dir).out, /No draw made/);
  }));

test("pool for DSA works offline from a saved LeetCode list: picks are real, free, liked, and the draw is saved", () =>
  withDir((dir) => {
    const problems: CatalogueEntry[] = [];
    let id = 5000;
    for (const tags of [["trie"], ["union-find"], ["segment-tree"], ["topological-sort"], ["monotonic-stack"], ["heap-priority-queue"], ["backtracking"], ["design"]]) for (const level of LEVELS as Level[]) for (let i = 0; i < 4; i++) problems.push(cat(id++, tags, { level, likes: 3000 + i }));
    problems.push(cat(id++, ["trie"], { paid: true }));
    fs.writeFileSync(path.join(dir, "none.json"), JSON.stringify({ at: Date.now(), problems }));
    const r = script(["pool", "--kind", "dsa", "--count", "5", "--seed", "4", "--patterns", "trie,union,segment,topological,design"], dir);
    assert.equal(r.code, 0, r.out);
    assert.equal((r.out.match(/PICK +\d+ /g) ?? []).length, 5);
    const draw = (JSON.parse(fs.readFileSync(path.join(dir, "draws.json"), "utf8")) as Draw[])[0];
    assert.equal(draw.slots.length, 5);
    const picks = draw.slots.flatMap((s) => ("picks" in s ? s.picks : []));
    assert.ok(picks.every((p) => p.number >= 1 && !(p.curated === false && p.number === id - 1)), "the premium problem is never drawn");
    assert.ok(new Set(draw.slots.map((s) => ("pattern" in s ? s.pattern : ""))).size === 5);
  }));

test("check --require-draw fails a session that was not built from a draw; without the flag it only warns", () =>
  withDir((dir) => {
    fs.writeFileSync(path.join(dir, "practice-1.md"), lldNote(1, ["Ferry crew rostering", "Lighthouse lamp maintenance", "Orchard harvest planner"]));
    const strict = script(["check", "1", "--require-draw"], dir);
    assert.equal(strict.code, 1, strict.out);
    assert.match(strict.out, /FAIL\s+this session was not built from a draw \(no draw was made for this number\)/);
    const lax = script(["check", "1"], dir);
    assert.equal(lax.code, 0, lax.out);
    assert.match(lax.out, /WARN\s+no draw holds this session to random variety/);
  }));

test("check holds a session to its draw: the right number of rows passes, another number fails, an old draw does not count", () =>
  withDir((dir) => {
    const made = script(["pool", "--kind", "lld", "--count", "3", "--seed", "5"], dir);
    assert.equal(made.code, 0, made.out);
    const titles = ["Ferry crew rostering", "Lighthouse lamp maintenance", "Orchard harvest planner"];
    fs.writeFileSync(path.join(dir, "practice-1.md"), lldNote(1, titles));
    const ok = script(["check", "1", "--require-draw"], dir);
    assert.equal(ok.code, 0, ok.out);
    assert.match(ok.out, /PASS\s+the session has the 3 rows of its draw/);

    fs.writeFileSync(path.join(dir, "practice-1.md"), lldNote(1, titles.slice(0, 2)));
    const short = script(["check", "1", "--require-draw"], dir);
    assert.equal(short.code, 1);
    assert.match(short.out, /FAIL\s+the draw for practice 1 has 3 rows, the session 2/);

    const drawFile = path.join(dir, "draws.json");
    const old = (JSON.parse(fs.readFileSync(drawFile, "utf8")) as Draw[]).map((d) => ({ ...d, at: new Date(Date.now() - 7 * 3600_000).toISOString() }));
    fs.writeFileSync(drawFile, JSON.stringify(old));
    fs.writeFileSync(path.join(dir, "practice-1.md"), lldNote(1, titles));
    const stale = script(["check", "1", "--require-draw"], dir);
    assert.equal(stale.code, 1);
    assert.match(stale.out, /more than 6 hours old/);
  }));
