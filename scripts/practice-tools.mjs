#!/usr/bin/env node
// Helper for whoever creates a practice session (an LLM, following content/notes/practice/overview.md).
// It supplies FACTS and CHECKS; the choice of problems and tasks stays with the LLM.
//
//   node scripts/practice-tools.mjs pool [--per-pattern 3] [--patterns "Stack,Trie"] [--seed 7]
//       DSA: what you have not solved, per pattern, what past sessions used. Also the next session number
//       and the tasks of past MySQL sessions (so a new one does not repeat them)
//   node scripts/practice-tools.mjs show <slug|number>
//       a LeetCode problem's level, tags and statement, so you can judge it before picking it
//   node scripts/practice-tools.mjs solved <numbers...>   |   export
//       have I solved it? / everything the app knows about the user, as one block to paste into a chat
//   node scripts/practice-tools.mjs check <practice number> [--time-box <minutes>] [--difficulty easy|medium]
//       (--time-box: the user chose the time box, e.g. 10080 for a week; the Time box line must say exactly that)
//       (--difficulty: the user chose a ceiling; no row may be harder: easy = Easy only, medium = up to Medium)
//       validates content/notes/practice/practice-<N>.md. DSA: every problem against LeetCode.
//       MySQL: every task is run on the MySQL container (needs Docker; it is started if it is not running)
//       LLD / HLD: the statements, the hidden rubrics, and that no problem repeats one of a past session
//
// Plain Node, no dependencies. DSA needs internet for `show`, `solved`, `export` and `check` (LeetCode's public data).

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

// Node warns that lib/*.ts has no "type" in package.json; harmless, and noise for whoever reads the output
process.removeAllListeners("warning");

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PRACTICE_DIR = process.env.PRACTICE_NOTES_DIR || path.join(ROOT, "content", "notes", "practice");
const imp = (rel) => import(pathToFileURL(path.join(ROOT, rel)).href);
const { PROBLEMS, PATTERN_ORDER } = await imp("lib/problems.ts");
const { parseSession, formatTimeBox, SESSION_MAX, MINUTES_PER_ITEM } = await imp("lib/practiceParse.ts");

/* ------------------------------- shared helpers ------------------------------- */

function loadSessions() {
  if (!fs.existsSync(PRACTICE_DIR)) return [];
  return fs
    .readdirSync(PRACTICE_DIR)
    .filter((f) => f.endsWith(".md"))
    .map((f) => ({ file: f, md: fs.readFileSync(path.join(PRACTICE_DIR, f), "utf8") }))
    .map(({ file, md }) => ({ file, md, c: parseSession(file, md) }))
    .filter((x) => x.c)
    .sort((a, b) => a.c.n - b.c.n);
}

/** Only the DSA sessions: what the pool, solved and export commands look at. */
const loadDsa = () => loadSessions().filter((x) => x.c.kind === "dsa");

function loadProgress() {
  try {
    return JSON.parse(fs.readFileSync(path.join(ROOT, "content", "progress.json"), "utf8")).progress ?? {};
  } catch {
    return {};
  }
}

const args = process.argv.slice(2);
const cmd = args[0];
const flag = (name, dflt) => {
  const i = args.indexOf("--" + name);
  return i >= 0 && args[i + 1] ? args[i + 1] : dflt;
};

function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

async function gql(query, variables) {
  const res = await fetch("https://leetcode.com/graphql", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      referer: "https://leetcode.com/",
      origin: "https://leetcode.com",
      "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36",
    },
    body: JSON.stringify({ query, variables }),
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`LeetCode answered HTTP ${res.status}`);
  return res.json();
}

const QUESTION = `query($s: String!) { question(titleSlug: $s) {
  questionFrontendId title titleSlug difficulty isPaidOnly content exampleTestcases
  topicTags { name } stats codeSnippets { langSlug code } } }`;

async function question(slug) {
  const j = await gql(QUESTION, { s: slug });
  return j.data?.question ?? null;
}

async function slugFor(arg) {
  if (!/^\d+$/.test(arg)) return arg.replace(/^https?:\/\/leetcode\.com\/problems\//, "").replace(/\/.*$/, "");
  const known = PROBLEMS.find((p) => String(p.lcNumber) === arg);
  if (known) return known.url.split("/problems/")[1].split("/")[0];
  const j = await gql(
    `query($k: String!) { problemsetQuestionList: questionList(categorySlug: "", limit: 10, skip: 0, filters: { searchKeywords: $k }) { data { frontendQuestionId: questionFrontendId titleSlug } } }`,
    { k: arg }
  );
  return j.data?.itemsetQuestionList?.data?.find((q) => q.frontendQuestionId === arg)?.titleSlug ?? null;
}

const decode = (s) =>
  s.replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&le;/g, "<=").replace(/&ge;/g, ">=").replace(/&amp;/g, "&");

function htmlToText(html) {
  return decode(
    html
      .replace(/<sup>(.*?)<\/sup>/gi, "^$1")
      .replace(/<li>/gi, "- ")
      .replace(/<\/(p|div|li|pre|ul|ol|h\d)>/gi, "\n")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<[^>]+>/g, "")
  )
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const normTitle = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const LEVEL_RANK = { Easy: 0, Medium: 1, Hard: 2 };
const LEVEL_RANK_LOWER = { easy: 0, medium: 1, hard: 2 };

/* ----------------------------------- pool ----------------------------------- */

function pool() {
  const progress = loadProgress();
  const contests = loadDsa();
  const inContest = new Map();
  for (const { c } of contests) for (const p of c.items) if (p.number) inContest.set(p.number, c.n);
  const status = (p) => progress[p.id]?.status ?? "TODO";
  const isOpen = (p) => status(p) !== "DONE";
  const weak = (p) => status(p) === "DONE" && (progress[p.id]?.revisit || (progress[p.id]?.confidence ?? 5) <= 2);
  const rand = rng(Number(flag("seed", String(Date.now() % 100000))));
  const per = Number(flag("per-pattern", "3"));
  const only = flag("patterns", "") ? flag("patterns", "").split(",").map((s) => s.trim().toLowerCase()) : null;

  // numbers already taken by ANY contest-<n>.md file (contest-3.md may be a plain list, not a contest)
  const taken = fs.existsSync(PRACTICE_DIR) ? fs.readdirSync(PRACTICE_DIR).map((f) => Number(f.match(/^practice-(\d+)\.md$/i)?.[1])).filter(Boolean) : [];
  console.log(`NEXT PRACTICE NUMBER: ${Math.max(0, ...taken, ...loadSessions().map((x) => x.c.n)) + 1}   (file: content/notes/practice/practice-<number>.md)`);
  console.log(`PROBLEMS IN THE APP: ${PROBLEMS.length}   OPEN (not Done): ${PROBLEMS.filter(isOpen).length}   NEED REVISIT (Done, low confidence or flagged): ${PROBLEMS.filter(weak).length}\n`);

  console.log("PAST DSA SESSIONS (do not reuse these problems):");
  if (!contests.length) console.log("  none yet");
  for (const { c } of contests)
    console.log(`  Practice ${c.n}: ${c.items.map((p) => `${p.number} ${p.title} [${p.level}]`).join(" | ")}`);

  const mysql = loadSessions().filter((x) => x.c.kind === "mysql");
  console.log("\nPAST MYSQL SESSIONS (do not repeat these tasks; vary the concepts):");
  if (!mysql.length) console.log("  none yet");
  for (const { c } of mysql) console.log(`  Practice ${c.n}: ${c.items.map((t) => `${t.title} [${t.level}]`).join(" | ")}`);

  for (const kind of ["lld", "hld"]) {
    const past = loadSessions().filter((x) => x.c.kind === kind);
    console.log(`\nPAST ${kind.toUpperCase()} SESSIONS (do not repeat these systems, not even in other words; choose a different, realistic system from another domain):`);
    if (!past.length) console.log("  none yet");
    for (const { c } of past) console.log(`  Practice ${c.n}: ${c.items.map((t) => `${t.title} [${t.level}]`).join(" | ")}`);
  }

  console.log("\nPATTERN OVERVIEW (open = not Done yet):");
  console.log("  " + "pattern".padEnd(30) + "total  open  revisit");
  for (const pat of PATTERN_ORDER) {
    const all = PROBLEMS.filter((p) => p.pattern === pat);
    if (!all.length) continue;
    console.log("  " + pat.padEnd(30) + String(all.length).padStart(5) + String(all.filter(isOpen).length).padStart(6) + String(all.filter(weak).length).padStart(9));
  }

  console.log(`\nCANDIDATES: open problems not used in a past session, ${per} random per pattern (change with --seed N for another draw).`);
  console.log("  format: number | title | level | status | companies");
  for (const pat of PATTERN_ORDER) {
    if (only && !only.includes(pat.toLowerCase())) continue;
    const list = PROBLEMS.filter((p) => p.pattern === pat && isOpen(p) && !inContest.has(p.lcNumber)).sort(() => rand() - 0.5).slice(0, per);
    if (!list.length) continue;
    console.log(`\n  [${pat}]`);
    for (const p of list) console.log(`    ${p.lcNumber} | ${p.title} | ${p.difficulty} | ${status(p)} | ${p.companies || "-"}`);
  }

  const revisit = PROBLEMS.filter(weak).sort(() => rand() - 0.5).slice(0, 8);
  if (revisit.length) {
    console.log("\nREVISIT CANDIDATES (solved before, but flagged or low confidence; at most 1 per 5 problems):");
    for (const p of revisit) console.log(`    ${p.lcNumber} | ${p.title} | ${p.difficulty} | ${p.pattern}`);
  }
  console.log(`\nNote: the list is the app's own ${PROBLEMS.length} problems. Any real, non-premium LeetCode problem is allowed; the \`check\` command verifies it.`);
}

/* ----------------------------------- show ----------------------------------- */

async function show(arg) {
  if (!arg) return fail("usage: show <slug|number>");
  const slug = await slugFor(arg);
  if (!slug) return fail(`No LeetCode problem found for "${arg}".`);
  const q = await question(slug);
  if (!q) return fail(`LeetCode has no problem with the slug "${slug}".`);
  const ac = (() => { try { return JSON.parse(q.stats).acRate; } catch { return "?"; } })();
  console.log(`${q.questionFrontendId}. ${q.title}   [${q.difficulty}]   acceptance ${ac}   https://leetcode.com/problems/${q.titleSlug}/`);
  console.log(`TAGS: ${q.topicTags.map((t) => t.name).join(", ") || "-"}`);
  if (q.isPaidOnly) return console.log("\nPREMIUM (paid only): the statement is not available. Do NOT use this problem in a session.");
  console.log("\nSTATEMENT (for your own reading, to judge the pattern and difficulty; it does not go into the note):\n");
  console.log(htmlToText(q.content));
}

/* ----------------------------------- check ----------------------------------- */

async function check(arg) {
  const n = Number(arg);
  if (!Number.isInteger(n)) return fail("usage: check <practice number>");
  const file = path.join(PRACTICE_DIR, `practice-${n}.md`);
  if (!fs.existsSync(file)) return fail(`content/notes/practice/practice-${n}.md does not exist.`);
  const md = fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n");
  const c = parseSession(`practice-${n}.md`, md);
  if (!c) return fail(`FAIL  practice-${n}.md is not a valid practice session: it needs a title like "# ${n}. Practice ${n}: DSA, <description>" (or "MySQL, ...") and a table with the columns # | Problem (or Task) | Level | Points | Start date | Start time | Status.`);
  const out = { pass: 0, warn: 0, fail: 0 };
  const say = (kind, msg) => {
    out[kind]++;
    console.log(`${kind.toUpperCase().padEnd(4)}  ${msg}`);
  };
  const ok = (cond, passMsg, failMsg, kind = "fail") => (cond ? say("pass", passMsg) : say(kind, failMsg), cond);
  const label = { dsa: "DSA", mysql: "MySQL", lld: "LLD", hld: "HLD" }[c.kind];
  const noun = c.kind === "dsa" ? "problems" : c.kind === "mysql" ? "tasks" : "design problems";

  // ---- what both kinds share: title, labels, facts line, time box, points, levels, statuses ----
  ok(c.n === n, `title says Practice ${n}`, `the title says Practice ${c.n}, but the file is practice-${n}.md`);
  const h1 = md.split("\n").find((l) => /^#\s/.test(l)) ?? "";
  ok(new RegExp(`^#\\s+${n}\\.\\s+Practice\\s+${n}\\s*:\\s*${label},\\s*\\S`).test(h1), `title format is '# N. Practice N: ${label}, description'`, `title should look like "# ${n}. Practice ${n}: ${label}, five ${noun}, easy to hard" (found: ${h1})`);

  const k = c.items.length;
  const max = SESSION_MAX[c.kind];
  ok(k >= 1 && k <= max, `${k} ${noun}`, `${/^[LH]LD$/.test(label) ? "an" : "a"} ${label} session has 1 to ${max} items, found ${k}; split bigger requests into several sessions`);
  ok(c.items.every((p, i) => p.q === `Q${i + 1}`), "rows are labelled Q1..Q" + k + " in order", "row labels must be Q1, Q2, ... in order");
  ok(!!c.day, `Practice day: ${c.day}`, 'missing "**Practice day: YYYY-MM-DD.**" line', "warn");
  const perItem = MINUTES_PER_ITEM[c.kind];
  const asked = flag("time-box", null); // the user chose the time box (minutes): it is used exactly, whatever the default rule says
  if (asked !== null) {
    const want = Number(asked);
    ok(Number.isInteger(want) && want >= 5 && want <= 86400, `custom time box ${asked} minutes`, `--time-box must be a whole number of minutes from 5 to 86400, got "${asked}"`);
    ok(c.timeBoxMinutes === want, `the Time box line says ${formatTimeBox(want)}, as asked`, `the user asked for a time box of ${formatTimeBox(want)}, but the Time box line says ${c.timeBoxMinutes ? formatTimeBox(c.timeBoxMinutes) : "no duration"}. Write "Time box: ${formatTimeBox(want)} in total, <points> points."`);
  } else if (c.kind !== "dsa" || k <= 10) ok(c.timeBoxMinutes === perItem * k, `time box ${c.timeBoxMinutes} min (${perItem} per ${noun.replace(/s$/, "")})`, `time box should be ${perItem * k} minutes (${perItem} per ${noun.replace(/s$/, "")}), found ${c.timeBoxMinutes}`, "warn");
  else ok(/Time box:\s*none/i.test(md), "untimed set (more than 10 problems): Time box: none", `a set of more than 10 problems is untimed: write "Time box: none, <points> points."`, "warn");
  const said = md.match(/Time box:[^\n]*?(\d+)\s*points/i)?.[1];
  ok(said && Number(said) === c.totalPoints, `points add up to ${c.totalPoints}`, `the Time box line says ${said ?? "no"} points but the Points column adds up to ${c.totalPoints}`);

  const levels = c.items.map((p) => LEVEL_RANK[p.level]);
  ok(levels.every((l) => l !== undefined), "every level is Easy, Medium or Hard", "a Level cell is not Easy/Medium/Hard");
  const ceiling = flag("difficulty", null); // the user chose the hardest level a row may have
  if (ceiling !== null) {
    ok(ceiling in LEVEL_RANK_LOWER, `difficulty ceiling ${ceiling}`, `--difficulty must be easy, medium or hard, got "${ceiling}"`);
    const top = LEVEL_RANK_LOWER[ceiling] ?? 2;
    const names = ["Easy", "Medium", "Hard"];
    ok(levels.every((l) => l <= top), `no row is harder than ${names[top]}`, `the user chose ${ceiling === "easy" ? "Easy only" : ceiling === "medium" ? "up to Medium" : "up to Hard"}, but ${c.items.filter((p) => LEVEL_RANK[p.level] > top).map((p) => `${p.q} is ${p.level}`).join(", ")}. Replace those rows with ${names[top]} or easier ones and keep the points at 3 for Easy, 4 to 6 for Medium`);
  }
  ok(levels.every((l, i) => i === 0 || l >= levels[i - 1]), "difficulty never goes down (easy to hard)", "rows must go from easy to hard: the Level column goes down somewhere");
  ok(c.items.every((p, i, a) => i === 0 || p.points >= a[i - 1].points), "points never go down", "points should not decrease from Q1 to the last row", "warn");
  ok(c.items.every((p) => p.status === "Not started"), "all statuses are Not started", "a new session should start with every Status = Not started", "warn");

  if (c.kind === "dsa") await checkDsa(n, c, md, ok, say, k);
  else if (c.kind === "mysql") await checkMysql(n, c, md, ok, say);
  else checkDesign(n, c, md, ok, say);

  console.log(`\n${out.fail ? "NOT READY" : "READY"}: ${out.pass} passed, ${out.warn} warnings, ${out.fail} failed.`);
  if (out.fail) process.exit(1);
}

async function checkDsa(n, c, md, ok, say, k) {
  // A DSA session is blind: the note must not say what kind of problem anything is, and holds no statements.
  const leaks = md.split("\n").filter((l) => /^#{2,}\s/.test(l) || /\b(answer key|key idea|pattern|hint|approach|technique|trick)\b/i.test(l));
  ok(!leaks.length, "the note gives no pattern, hint or statement", `the note gives something away or holds extra sections (${leaks.length} line(s), e.g. "${(leaks[0] ?? "").trim().slice(0, 60)}"): a DSA note is the title, the table and the facts line only. No answer key, no pattern, no key idea, no statements`);

  // balance, judged from the app's own list (printed as counts only, so the check itself spoils nothing)
  const known = c.items.map((p) => PROBLEMS.find((x) => x.lcNumber === p.number)).filter(Boolean);
  if (known.length) {
    const pats = known.map((x) => x.pattern);
    const distinct = new Set(pats).size;
    ok(k > 8 ? distinct >= Math.ceil(known.length / 2) : distinct === known.length, `${distinct} different patterns among the ${known.length} problems in the app's list`, `too many problems share a pattern (${distinct} patterns for ${known.length} problems in the app's list). Aim for all different (at most 2 of one pattern when there are more than 8)`, "warn");
  }

  // duplicates, and problems you have already solved
  const seen = new Map();
  for (const { c: o } of loadDsa()) if (o.n !== n) for (const p of o.items) if (p.number) seen.set(p.number, o.n);
  const progress = loadProgress();
  for (const p of c.items) {
    ok(!!p.number && !!p.slug && p.url === `https://leetcode.com/problems/${p.slug}/`, `${p.q}: link looks right`, `${p.q}: the Problem cell must be [number Title](https://leetcode.com/problems/<slug>/)`);
    ok(!seen.has(p.number), `${p.q}: not used in an earlier session`, `${p.q}: ${p.number} was already in Practice ${seen.get(p.number)}`);
    const inApp = PROBLEMS.find((x) => x.lcNumber === p.number);
    if (inApp && progress[inApp.id]?.status === "DONE") say("warn", `${p.q}: ${p.number} is already Done in your tracker, so this is not blind (fine only as a deliberate revisit)`);
  }
  ok(new Set(c.items.map((p) => p.number)).size === k, "no duplicate problems in this session", "the same problem appears twice");

  // every problem against LeetCode itself
  console.log("\nchecking each problem against LeetCode ...");
  for (const p of c.items) {
    try {
      const q = await question(p.slug);
      if (!q) {
        say("fail", `${p.q}: LeetCode has no problem with the slug "${p.slug}"`);
      } else {
        ok(Number(q.questionFrontendId) === p.number, `${p.q}: number ${p.number} matches`, `${p.q}: the slug "${p.slug}" is problem ${q.questionFrontendId}, not ${p.number}`);
        ok(normTitle(q.title) === normTitle(p.title), `${p.q}: title matches ("${q.title}")`, `${p.q}: LeetCode calls it "${q.title}", the note says "${p.title}"`);
        ok(q.difficulty === p.level, `${p.q}: level ${q.difficulty} matches`, `${p.q}: LeetCode says ${q.difficulty}, the note says ${p.level}`);
        ok(!q.isPaidOnly, `${p.q}: free problem`, `${p.q}: PREMIUM (paid only): replace it`);
      }
    } catch (e) {
      say("warn", `${p.q}: could not reach LeetCode (${e.message}); this problem was not verified`);
    }
    await sleep(300);
  }
}

// Words that name a design pattern or a technology: a design problem says what to build, not how (the rubric may name them).
const DESIGN_HINTS = /\b(strategy pattern|observer pattern|factory pattern|factory method|abstract factory|singleton|decorator pattern|builder pattern|state pattern|command pattern|chain of responsibility|design pattern|use a queue|use a cache|add a cache|message queue|kafka|redis|sharding|shard it|consistent hashing|cqrs|saga|microservices?)\b/i;
const FILLER = new Set(["design", "a", "an", "the", "system", "service", "application", "app", "platform", "for", "of", "with", "and", "to", "like", "in", "on", "our", "my", "that", "using", "backend", "framework", "library"]);
const significant = (t) => new Set(t.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter((w) => w && !FILLER.has(w)));
/** Two titles that name the same thing in other words: "Parking garage with reserved bays" and "Garage parking with bays". */
function sameThing(a, b) {
  const x = significant(a);
  const y = significant(b);
  if (!x.size || !y.size) return false;
  const shared = [...x].filter((w) => y.has(w)).length;
  return shared / (x.size + y.size - shared) >= 0.6;
}

function checkDesign(n, c, md, ok, say) {
  const hld = c.kind === "hld";
  for (const t of c.items) {
    ok(t.statement.length >= 150, `${t.q}: has a statement`, `${t.q}: the "## ${t.q}." section needs the problem written out: a short scenario, the requirements as a list, and what to produce`);
    ok(/^\s*[-*]\s+\S/m.test(t.statement), `${t.q}: lists its requirements`, `${t.q}: list the requirements as bullets, so the candidate knows what the design must handle`, "warn");
    ok(/what to produce/i.test(t.statement), `${t.q}: says what to produce`, `${t.q}: end the statement with "What to produce: ..." (${hld ? "requirements and numbers, the API, the data model, the architecture, the trade-offs" : "the classes and interfaces with their responsibilities, a class sketch, the code of the core flow"})`, "warn");
    ok(t.rubric.length >= 250, `${t.q}: has a rubric (${t.rubric.length} characters)`, `${t.q}: add the hidden rubric as <!-- rubric ... --> after the statement: what a strong answer covers, the common mistakes and two or three follow-up questions (at least 250 characters)`);
    ok(!DESIGN_HINTS.test(t.title + "\n" + t.statement), `${t.q}: names no pattern or technology`, `${t.q}: the title or statement names "${(t.title + " " + t.statement).match(DESIGN_HINTS)?.[0]}". Say what to build, not how; the rubric may name it`, "warn");
    ok(!/```/.test(t.statement), `${t.q}: the statement holds no code`, `${t.q}: the statement must not hold a code block or a diagram: that would be the answer`);
    ok(!t.rubric.includes("```sql"), `${t.q}: no SQL fence`, `${t.q}: a design problem has no sql schema or solution`);
  }
  ok(new Set(c.items.map((t) => t.title.toLowerCase())).size === c.items.length, "problem titles are all different", "two problems have the same title");
  // different systems inside the session, and none the same as a past session of this kind
  const own = c.items.flatMap((a, i) => c.items.slice(i + 1).filter((b) => sameThing(a.title, b.title)).map((b) => `${a.q} and ${b.q}`));
  ok(!own.length, "no two problems are the same system", `${own.join(", ")} name the same system in other words: pick different systems`);
  const past = loadSessions().filter((x) => x.c.kind === c.kind && x.c.n !== n).flatMap((x) => x.c.items.map((t) => ({ n: x.c.n, title: t.title })));
  for (const t of c.items) {
    const hit = past.find((p) => sameThing(t.title, p.title));
    ok(!hit, `${t.q}: not a repeat of a past session`, `${t.q}: "${t.title}" is the same system as "${hit?.title}" in Practice ${hit?.n}. Pick a different one`);
  }
}

// Words that would tell the user which SQL feature a task needs. A task says what to find, not how.
const SQL_HINTS = /\b(window function|cte|common table expression|recursive|subquery|sub-query|self[- ]join|left join|inner join|group by|having|row_number|rank\(\)|dense_rank|lag\(|lead\(|over\s*\(|pivot|use a join|use a subquery)\b/i;
// What a task's tables may contain: tables and rows, nothing that changes the server.
const SQL_FORBIDDEN = /\b(drop\s+(database|user|schema)|create\s+(database|schema|user)|alter\s+user|grant|revoke|set\s+global|load\s+data|into\s+(outfile|dumpfile)|shutdown|use\s+\w+\s*;|install\s+plugin|source\s)/i;

async function checkMysql(n, c, md, ok, say) {
  const eng = await imp("lib/mysqlEngine.ts");

  // statements, schemas and reference queries are all there, and say nothing about the technique
  for (const t of c.items) {
    ok(t.statement.length >= 25, `${t.q}: has a statement`, `${t.q}: the "## ${t.q}." section needs the task written out (what to return, the output columns, the order)`);
    ok(!!t.schema.trim(), `${t.q}: has a schema block`, `${t.q}: add a \`\`\`sql schema fence with CREATE TABLE and INSERT statements`);
    ok(!!t.solution.trim(), `${t.q}: has a reference query`, `${t.q}: add the reference query inside <!-- solution ... -->`);
    ok(!SQL_FORBIDDEN.test(t.schema), `${t.q}: the schema only builds tables and rows`, `${t.q}: the schema block may only hold CREATE TABLE and INSERT (found something that changes the server)`);
    ok(!SQL_HINTS.test(t.title + "\n" + t.statement), `${t.q}: no hint about the technique`, `${t.q}: the title or statement names the SQL feature to use ("${(t.title + " " + t.statement).match(SQL_HINTS)?.[0]}"). Say what to find, not how`, "warn");
    ok(/`[A-Za-z_]+`/.test(t.statement) || /column/i.test(t.statement), `${t.q}: names its output columns`, `${t.q}: say which columns to return, in backticks (the comparison is by values, but the user needs to know)`, "warn");
    if (t.orderMatters) ok(/\border\s+by\b/i.test(t.solution), `${t.q}: ordered output has an ORDER BY`, `${t.q}: "Order: matters" but the reference query has no ORDER BY`);
  }
  const titles = c.items.map((t) => t.title.toLowerCase());
  ok(new Set(titles).size === c.items.length, "task titles are all different", "two tasks have the same title");

  // each task runs for real: the schema loads, the reference query is a single SELECT, and it gives a stable, small answer
  console.log("\nrunning each task on the MySQL container ...");
  // Docker may be off or asleep and the container stopped: wake and start whatever is needed, but for no longer than a
  // tool call may last (about two minutes). The app does the same, with more time, before it asks for a session at all.
  const st = await eng.ensureEngineReady({ maxMs: 100_000, onStep: (m) => console.log(m + " ...") });
  if (st.state !== "ready") return say("fail", `MySQL is not available, so the tasks could not be run: ${st.detail} This is a problem of the PC, not of the session: run the check again once MySQL is running.`);

  for (const t of c.items) {
    const db = eng.taskDb(n, t.q);
    const r1 = await eng.runTask({ db, schema: t.schema, solution: t.solution, orderMatters: t.orderMatters, sql: t.solution });
    if (r1.error) {
      say("fail", `${t.q}: ${r1.error}`);
      continue;
    }
    ok(r1.verdict?.ok, `${t.q}: the reference query passes its own check`, `${t.q}: the reference query does not match itself (${r1.verdict?.message})`);
    const rows = r1.expected?.rows.length ?? 0;
    ok(rows >= 1, `${t.q}: the expected output has ${rows} row(s)`, `${t.q}: the reference query returns no rows. Change the data so there is something to find`);
    ok(rows <= 100, `${t.q}: the expected output is small enough to read`, `${t.q}: the expected output has ${rows} rows; keep it to 100 or fewer`, "warn");
    // deterministic: a second run gives the same rows (no RAND(), NOW(), UUID() ...)
    const r2 = await eng.runTask({ db, schema: t.schema, solution: t.solution, orderMatters: false, sql: t.solution });
    const same = JSON.stringify(r1.result?.rows) === JSON.stringify(r2.result?.rows) || (!t.orderMatters && JSON.stringify([...(r1.result?.rows ?? [])].sort()) === JSON.stringify([...(r2.result?.rows ?? [])].sort()));
    ok(same, `${t.q}: the answer is the same on every run`, `${t.q}: the reference query gives different rows on a second run (RAND, NOW, an unstable ORDER BY?)`);
  }
}

/* ------------------------- solved / export (what do I know about the user?) ------------------------- */

const leetUser = () => flag("user", "") || (() => {
  try {
    return JSON.parse(fs.readFileSync(path.join(ROOT, "content", "progress.json"), "utf8")).leetcode?.username ?? "";
  } catch {
    return "";
  }
})();

// the last <= 20 accepted submissions of the user's PUBLIC LeetCode profile (all that LeetCode exposes without a login)
async function recentSolves(user) {
  if (!user) return { user: "", error: "no LeetCode username (connect it on the Problems page, or pass --user <name>)" };
  try {
    const j = await gql(
      `query($u: String!) { matchedUser(username: $u) { submitStatsGlobal { acSubmissionNum { difficulty count } } } recentAcSubmissionList(username: $u, limit: 20) { titleSlug title timestamp } }`,
      { u: user }
    );
    if (!j.data?.matchedUser) return { user, error: `LeetCode has no public profile named "${user}"` };
    const n = (d) => j.data.matchedUser.submitStatsGlobal.acSubmissionNum.find((x) => x.difficulty === d)?.count ?? 0;
    return {
      user,
      total: { all: n("All"), easy: n("Easy"), medium: n("Medium"), hard: n("Hard") },
      list: (j.data.recentAcSubmissionList ?? []).map((s) => ({ slug: s.titleSlug, title: s.title, date: new Date(Number(s.timestamp) * 1000).toISOString().slice(0, 10) })),
    };
  } catch (e) {
    return { user, error: `could not reach LeetCode (${e.message})` };
  }
}

// Have I solved it? One line per problem, from every source we have.
async function solved(items) {
  if (!items.length) return fail("usage: solved <number|slug> [<number|slug> ...]   [--user <leetcode name>]");
  const progress = loadProgress();
  const contests = loadDsa();
  const recent = await recentSolves(leetUser());
  for (const raw of items) {
    const slug = await slugFor(raw);
    const inApp = PROBLEMS.find((p) => (slug && p.url.includes(`/problems/${slug}/`)) || String(p.lcNumber) === raw);
    const where = contests.flatMap(({ c }) => c.items.filter((p) => (inApp && p.number === inApp.lcNumber) || (slug && p.slug === slug)).map((p) => `Practice ${c.n} ${p.q}`));
    const onLeet = slug && recent.list?.find((s) => s.slug === slug);
    const app = inApp ? `${progress[inApp.id]?.status ?? "TODO"}${progress[inApp.id]?.revisit ? " (flagged revisit)" : ""}` : "not in the app's list";
    const leet = recent.error ? `unknown (${recent.error})` : onLeet ? `accepted ${onLeet.date}` : "not among the last 20 accepted (it may still have been solved earlier)";
    const verdict = (inApp && progress[inApp.id]?.status === "DONE") || onLeet || where.length ? "TREAT AS SOLVED / USED: do not pick it" : "no sign of it being solved: usable";
    console.log(`${raw}${inApp ? " " + inApp.title : slug ? " " + slug : ""}\n   tracker: ${app}\n   LeetCode: ${leet}\n   in sessions: ${where.join(", ") || "no"}\n   => ${verdict}`);
  }
}

// Everything an LLM needs to know about the user, as one block of text to paste into any chat.
async function exportPack() {
  const progress = loadProgress();
  const contests = loadDsa();
  const status = (p) => progress[p.id]?.status ?? "TODO";
  const weak = (p) => status(p) === "DONE" && (progress[p.id]?.revisit || (progress[p.id]?.confidence ?? 5) <= 2);
  const taken = fs.existsSync(PRACTICE_DIR) ? fs.readdirSync(PRACTICE_DIR).map((f) => Number(f.match(/^practice-(\d+)\.md$/i)?.[1])).filter(Boolean) : [];
  const recent = await recentSolves(leetUser());
  const L = [];
  L.push("=== EXPORT FOR PRACTICE CREATION: paste this whole block into the chat that has the rules note ===");
  L.push(`date: ${new Date().toISOString().slice(0, 10)}`);
  L.push(`next practice number: ${Math.max(0, ...taken, ...loadSessions().map((x) => x.c.n)) + 1}  (save as content/notes/practice/practice-<number>.md)`);
  L.push(recent.error ? `LeetCode: ${recent.error}` : `LeetCode user: ${recent.user}, ${recent.total.all} solved (${recent.total.easy} easy, ${recent.total.medium} medium, ${recent.total.hard} hard)`);
  if (recent.list) L.push(`last accepted on LeetCode (newest first, max 20): ${recent.list.map((s) => `${s.slug} ${s.date}`).join("; ")}`);
  L.push(`\nSOLVED in the tracker (Done), LeetCode numbers: ${PROBLEMS.filter((p) => status(p) === "DONE").map((p) => p.lcNumber).sort((a, b) => a - b).join(",")}`);
  L.push(`REVISIT (Done, but flagged or low confidence): ${PROBLEMS.filter(weak).map((p) => p.lcNumber).sort((a, b) => a - b).join(",")}`);
  L.push(`\nUSED IN PAST DSA SESSIONS (never reuse): ${contests.map(({ c }) => `Practice ${c.n}: ${c.items.map((p) => p.number).join(",")}`).join(" | ") || "none"}`);
  L.push("\nNOT SOLVED YET, from the app's own list, by pattern (number title level):");
  for (const pat of PATTERN_ORDER) {
    const open = PROBLEMS.filter((p) => p.pattern === pat && status(p) !== "DONE");
    if (open.length) L.push(`  [${pat}] ` + open.map((p) => `${p.lcNumber} ${p.title} (${p.difficulty[0]})`).join("; "));
  }
  console.log(L.join("\n"));
}

function fail(msg) {
  console.error(msg);
  process.exit(1);
}

if (cmd === "pool") pool();
else if (cmd === "show") await show(args[1]);
else if (cmd === "check") await check(args[1]);
else if (cmd === "solved") await solved(args.slice(1).filter((a, i, all) => !a.startsWith("--") && all[i - 1] !== "--user"));
else if (cmd === "export") await exportPack();
else fail("usage: node scripts/practice-tools.mjs pool | show <slug|number> | solved <numbers...> | export | check <practice number> [--time-box <minutes>] [--difficulty easy|medium]");
