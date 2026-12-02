#!/usr/bin/env node
// Helper for whoever creates a contest (an LLM, following content/notes/contest/overview.md).
// It supplies FACTS and CHECKS; the choice of problems stays with the LLM.
//
//   node scripts/contest-tools.mjs pool [--per-pattern 3] [--patterns "Stack,Trie"] [--seed 7]
//       what you have not solved, per pattern, what past contests used, the next contest number
//   node scripts/contest-tools.mjs show <slug|number>
//       a problem's level, tags and statement from LeetCode, so you can judge it before picking it
//   node scripts/contest-tools.mjs solved <numbers...>   |   export
//       have I solved it? / everything the app knows about the user, as one block to paste into a chat
//   node scripts/contest-tools.mjs check <contest number>
//       validates content/notes/contest/contest-<N>.md and every problem in it against LeetCode
//
// Plain Node, no dependencies. Needs internet for `show`, `solved`, `export` and `check` (LeetCode's public data).

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

// Node warns that lib/*.ts has no "type" in package.json; harmless, and noise for whoever reads the output
process.removeAllListeners("warning");

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CONTEST_DIR = path.join(ROOT, "content", "notes", "contest");
const imp = (rel) => import(pathToFileURL(path.join(ROOT, rel)).href);
const { PROBLEMS, PATTERN_ORDER } = await imp("lib/problems.ts");
const { parseContest } = await imp("lib/contestParse.ts");

/* ------------------------------- shared helpers ------------------------------- */

function loadContests() {
  if (!fs.existsSync(CONTEST_DIR)) return [];
  return fs
    .readdirSync(CONTEST_DIR)
    .filter((f) => f.endsWith(".md"))
    .map((f) => ({ file: f, md: fs.readFileSync(path.join(CONTEST_DIR, f), "utf8") }))
    .map(({ file, md }) => ({ file, md, c: parseContest(file, md) }))
    .filter((x) => x.c)
    .sort((a, b) => a.c.n - b.c.n);
}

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
  return j.data?.problemsetQuestionList?.data?.find((q) => q.frontendQuestionId === arg)?.titleSlug ?? null;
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

/* ----------------------------------- pool ----------------------------------- */

function pool() {
  const progress = loadProgress();
  const contests = loadContests();
  const inContest = new Map();
  for (const { c } of contests) for (const p of c.problems) if (p.number) inContest.set(p.number, c.n);
  const status = (p) => progress[p.id]?.status ?? "TODO";
  const isOpen = (p) => status(p) !== "DONE";
  const weak = (p) => status(p) === "DONE" && (progress[p.id]?.revisit || (progress[p.id]?.confidence ?? 5) <= 2);
  const rand = rng(Number(flag("seed", String(Date.now() % 100000))));
  const per = Number(flag("per-pattern", "3"));
  const only = flag("patterns", "") ? flag("patterns", "").split(",").map((s) => s.trim().toLowerCase()) : null;

  // numbers already taken by ANY contest-<n>.md file (contest-3.md may be a plain list, not a contest)
  const taken = fs.existsSync(CONTEST_DIR) ? fs.readdirSync(CONTEST_DIR).map((f) => Number(f.match(/^contest-(\d+)\.md$/i)?.[1])).filter(Boolean) : [];
  console.log(`NEXT CONTEST NUMBER: ${Math.max(0, ...taken, ...contests.map((x) => x.c.n)) + 1}   (file: content/notes/contest/contest-<number>.md)`);
  console.log(`PROBLEMS IN THE APP: ${PROBLEMS.length}   OPEN (not Done): ${PROBLEMS.filter(isOpen).length}   NEED REVISIT (Done, low confidence or flagged): ${PROBLEMS.filter(weak).length}\n`);

  console.log("PAST CONTESTS (do not reuse these problems):");
  if (!contests.length) console.log("  none yet");
  for (const { c } of contests)
    console.log(`  Contest ${c.n}: ${c.problems.map((p) => `${p.number} ${p.title} [${p.level}]`).join(" | ")}`);

  console.log("\nPATTERN OVERVIEW (open = not Done yet):");
  console.log("  " + "pattern".padEnd(30) + "total  open  revisit");
  for (const pat of PATTERN_ORDER) {
    const all = PROBLEMS.filter((p) => p.pattern === pat);
    if (!all.length) continue;
    console.log("  " + pat.padEnd(30) + String(all.length).padStart(5) + String(all.filter(isOpen).length).padStart(6) + String(all.filter(weak).length).padStart(9));
  }

  console.log(`\nCANDIDATES: open problems not used in a past contest, ${per} random per pattern (change with --seed N for another draw).`);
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
  if (q.isPaidOnly) return console.log("\nPREMIUM (paid only): the statement is not available. Do NOT use this problem in a contest.");
  console.log("\nSTATEMENT (for your own reading, to judge the pattern and difficulty; it does not go into the note):\n");
  console.log(htmlToText(q.content));
}

/* ----------------------------------- check ----------------------------------- */

async function check(arg) {
  const n = Number(arg);
  if (!Number.isInteger(n)) return fail("usage: check <contest number>");
  const contests = loadContests();
  const file = path.join(CONTEST_DIR, `contest-${n}.md`);
  if (!fs.existsSync(file)) return fail(`content/notes/contest/contest-${n}.md does not exist.`);
  const md = fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n");
  const lines = (t) => t.split("\n");
  const c = parseContest(`contest-${n}.md`, md);
  const out = { pass: 0, warn: 0, fail: 0 };
  const say = (kind, msg) => {
    out[kind]++;
    console.log(`${kind.toUpperCase().padEnd(4)}  ${msg}`);
  };
  const ok = (cond, passMsg, failMsg, kind = "fail") => (cond ? say("pass", passMsg) : say(kind, failMsg), cond);

  if (!c) return fail(`FAIL  contest-${n}.md is not a valid contest: it needs a title like "# ${n}. Contest ${n}: <description>" and a table with the columns # | Problem | Level | Points | Start date | Start time | Status.`);
  ok(c.n === n, `title says Contest ${n}`, `the title says Contest ${c.n}, but the file is contest-${n}.md`);
  const h1 = md.split("\n").find((l) => /^#\s/.test(l)) ?? "";
  ok(new RegExp(`^#\\s+${n}\\.\\s+Contest\\s+${n}\\s*:\\s*\\S`).test(h1), "title format is '# N. Contest N: description'", `title should look like "# ${n}. Contest ${n}: five problems, easy to hard" (found: ${h1})`);

  const k = c.problems.length;
  ok(k >= 1 && k <= 25, `${k} problems`, `a contest note has 1 to 25 problems, found ${k}; split bigger requests into several contests`);
  ok(c.problems.every((p, i) => p.q === `Q${i + 1}`), "problems are labelled Q1..Q" + k + " in order", "problem labels must be Q1, Q2, ... in order");
  ok(!!c.day, `Contest day: ${c.day}`, 'missing "**Contest day: YYYY-MM-DD.**" line', "warn");
  if (k <= 10) ok(c.timeBoxMinutes === 30 * k, `time box ${c.timeBoxMinutes} min (30 per problem)`, `time box should be ${30 * k} minutes (30 per problem), found ${c.timeBoxMinutes}`, "warn");
  else ok(/Time box:\s*none/i.test(md), "untimed set (more than 10 problems): Time box: none", `a set of more than 10 problems is untimed: write "Time box: none, <points> points."`, "warn");
  const said = md.match(/Time box:[^\n]*?(\d+)\s*points/i)?.[1];
  ok(said && Number(said) === c.totalPoints, `points add up to ${c.totalPoints}`, `the Time box line says ${said ?? "no"} points but the Points column adds up to ${c.totalPoints}`);

  const levels = c.problems.map((p) => LEVEL_RANK[p.level]);
  ok(levels.every((l) => l !== undefined), "every level is Easy, Medium or Hard", "a Level cell is not Easy/Medium/Hard");
  ok(levels.every((l, i) => i === 0 || l >= levels[i - 1]), "difficulty never goes down (easy to hard)", "problems must go from easy to hard: the Level column goes down somewhere");
  ok(c.problems.every((p, i, a) => i === 0 || p.points >= a[i - 1].points), "points never go down", "points should not decrease from Q1 to the last problem", "warn");
  ok(c.problems.every((p) => p.status === "Not started"), "all statuses are Not started", "a new contest should start with every Status = Not started", "warn");

  // A contest is blind: the note must not say what kind of problem anything is, and holds no statements.
  const leaks = lines(md).filter((l) => /^#{2,}\s/.test(l) || /\b(answer key|key idea|pattern|hint|approach|technique|trick)\b/i.test(l));
  ok(!leaks.length, "the note gives no pattern, hint or statement", `the note gives something away or holds extra sections (${leaks.length} line(s), e.g. "${(leaks[0] ?? "").trim().slice(0, 60)}"): a contest note is the title, the table and the facts line only. No answer key, no pattern, no key idea, no statements`);

  // balance, judged from the app's own list (printed as counts only, so the check itself spoils nothing)
  const known = c.problems.map((p) => PROBLEMS.find((x) => x.lcNumber === p.number)).filter(Boolean);
  if (known.length) {
    const pats = known.map((x) => x.pattern);
    const distinct = new Set(pats).size;
    ok(k > 8 ? distinct >= Math.ceil(known.length / 2) : distinct === known.length, `${distinct} different patterns among the ${known.length} problems in the app's list`, `too many problems share a pattern (${distinct} patterns for ${known.length} problems in the app's list). Aim for all different (at most 2 of one pattern when there are more than 8)`, "warn");
  }

  // duplicates, and problems you have already solved
  const seen = new Map();
  for (const { c: o } of contests) if (o.n !== n) for (const p of o.problems) if (p.number) seen.set(p.number, o.n);
  const progress = loadProgress();
  for (const p of c.problems) {
    ok(!!p.number && !!p.slug && p.url === `https://leetcode.com/problems/${p.slug}/`, `${p.q}: link looks right`, `${p.q}: the Problem cell must be [number Title](https://leetcode.com/problems/<slug>/)`);
    ok(!seen.has(p.number), `${p.q}: not used in an earlier contest`, `${p.q}: ${p.number} was already in Contest ${seen.get(p.number)}`);
    const inApp = PROBLEMS.find((x) => x.lcNumber === p.number);
    if (inApp && progress[inApp.id]?.status === "DONE") say("warn", `${p.q}: ${p.number} is already Done in your tracker, so this is not blind (fine only as a deliberate revisit)`);
  }
  ok(new Set(c.problems.map((p) => p.number)).size === k, "no duplicate problems in this contest", "the same problem appears twice");

  // every problem against LeetCode itself
  console.log("\nchecking each problem against LeetCode ...");
  for (const p of c.problems) {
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

  console.log(`\n${out.fail ? "NOT READY" : "READY"}: ${out.pass} passed, ${out.warn} warnings, ${out.fail} failed.`);
  if (out.fail) process.exit(1);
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
  const contests = loadContests();
  const recent = await recentSolves(leetUser());
  for (const raw of items) {
    const slug = await slugFor(raw);
    const inApp = PROBLEMS.find((p) => (slug && p.url.includes(`/problems/${slug}/`)) || String(p.lcNumber) === raw);
    const where = contests.flatMap(({ c }) => c.problems.filter((p) => (inApp && p.number === inApp.lcNumber) || (slug && p.slug === slug)).map((p) => `Contest ${c.n} ${p.q}`));
    const onLeet = slug && recent.list?.find((s) => s.slug === slug);
    const app = inApp ? `${progress[inApp.id]?.status ?? "TODO"}${progress[inApp.id]?.revisit ? " (flagged revisit)" : ""}` : "not in the app's list";
    const leet = recent.error ? `unknown (${recent.error})` : onLeet ? `accepted ${onLeet.date}` : "not among the last 20 accepted (it may still have been solved earlier)";
    const verdict = (inApp && progress[inApp.id]?.status === "DONE") || onLeet || where.length ? "TREAT AS SOLVED / USED: do not pick it" : "no sign of it being solved: usable";
    console.log(`${raw}${inApp ? " " + inApp.title : slug ? " " + slug : ""}\n   tracker: ${app}\n   LeetCode: ${leet}\n   in contests: ${where.join(", ") || "no"}\n   => ${verdict}`);
  }
}

// Everything an LLM needs to know about the user, as one block of text to paste into any chat.
async function exportPack() {
  const progress = loadProgress();
  const contests = loadContests();
  const status = (p) => progress[p.id]?.status ?? "TODO";
  const weak = (p) => status(p) === "DONE" && (progress[p.id]?.revisit || (progress[p.id]?.confidence ?? 5) <= 2);
  const taken = fs.existsSync(CONTEST_DIR) ? fs.readdirSync(CONTEST_DIR).map((f) => Number(f.match(/^contest-(\d+)\.md$/i)?.[1])).filter(Boolean) : [];
  const recent = await recentSolves(leetUser());
  const L = [];
  L.push("=== EXPORT FOR CONTEST CREATION: paste this whole block into the chat that has the rules note ===");
  L.push(`date: ${new Date().toISOString().slice(0, 10)}`);
  L.push(`next contest number: ${Math.max(0, ...taken, ...contests.map((x) => x.c.n)) + 1}  (save as content/notes/contest/contest-<number>.md)`);
  L.push(recent.error ? `LeetCode: ${recent.error}` : `LeetCode user: ${recent.user}, ${recent.total.all} solved (${recent.total.easy} easy, ${recent.total.medium} medium, ${recent.total.hard} hard)`);
  if (recent.list) L.push(`last accepted on LeetCode (newest first, max 20): ${recent.list.map((s) => `${s.slug} ${s.date}`).join("; ")}`);
  L.push(`\nSOLVED in the tracker (Done), LeetCode numbers: ${PROBLEMS.filter((p) => status(p) === "DONE").map((p) => p.lcNumber).sort((a, b) => a - b).join(",")}`);
  L.push(`REVISIT (Done, but flagged or low confidence): ${PROBLEMS.filter(weak).map((p) => p.lcNumber).sort((a, b) => a - b).join(",")}`);
  L.push(`\nUSED IN PAST CONTESTS (never reuse): ${contests.map(({ c }) => `Contest ${c.n}: ${c.problems.map((p) => p.number).join(",")}`).join(" | ") || "none"}`);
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
else fail("usage: node scripts/contest-tools.mjs pool | show <slug|number> | solved <numbers...> | export | check <contest number>");
