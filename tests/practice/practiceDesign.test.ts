import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { MAX_REVIEWS, addReview, readAnswers, reviewsOf, saveWork, works } from "../../lib/practice/practiceAnswers";
import { parseSession, publicSession } from "../../lib/practice/practiceParse";
import { reviewApproach, reviewPrompt, validateReview, type ReviewInput } from "../../lib/practice/practiceReview";

const STATEMENT_1 = [
  "A multi-storey garage has bays of several sizes, and some bays are kept for monthly pass holders.",
  "",
  "- A car is given the nearest free bay it fits and the driver gets a ticket.",
  "- On exit the fee is worked out from the time spent.",
  "- Reserved bays are only given to pass holders.",
  "",
  "What to produce: the classes and interfaces with their responsibilities, a class sketch, and the code of the entry and exit flow.",
].join("\n");
const RUBRIC_1 = "Entities: Garage, Floor, Bay, Vehicle, Ticket and PassHolder. Bay size and vehicle size compare through one rule, not an if-chain. A fee policy sits behind an interface so pricing can change. Reserved bays are a property of the bay, checked when a bay is given. Mistakes: one class that does everything, a subclass per vehicle with no behaviour, no ticket entity. Follow-ups: two cars arrive for the last bay; a new vehicle type.";

function designNote(kind: "LLD" | "HLD", n = 14, rows: { q: string; title: string; level: string; points: number }[] = [{ q: "Q1", title: "Parking garage with reserved bays", level: "Easy", points: 3 }]) {
  const per = kind === "LLD" ? 30 : 45;
  const pts = rows.reduce((s, r) => s + r.points, 0);
  const box = per * rows.length;
  return [
    `# ${n}. Practice ${n}: ${kind}, ${rows.length} design problem${rows.length === 1 ? "" : "s"}, easy to hard`,
    "",
    "| # | Task | Level | Points | Start date | Start time | Status |",
    "|---|---|---|---|---|---|---|",
    ...rows.map((r) => `| ${r.q} | ${r.title} | ${r.level} | ${r.points} | | | Not started |`),
    "",
    `**Practice day: 2026-12-18.** Time box: ${box >= 60 && box % 60 === 0 ? `${box / 60} hour${box === 60 ? "" : "s"}` : `${box} minutes`} in total, ${pts} points.`,
    "",
    ...rows.flatMap((r) => [`## ${r.q}. ${r.title}`, "", STATEMENT_1, "", `<!-- rubric\n${RUBRIC_1}\n-->`, ""]),
  ].join("\n");
}

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "design-"));
const done = (dir: string) => fs.rmSync(dir, { recursive: true, force: true });

/* ----------------------------------- the note ----------------------------------- */

test("an LLD note is a design session: statements and rubrics are read, and the rubric never reaches the browser", () => {
  const s = parseSession("practice-14.md", designNote("LLD"));
  assert.ok(s && s.kind === "lld");
  assert.equal(s.items.length, 1);
  const t = s.items[0] as { title: string; statement: string; rubric: string; status: string };
  assert.equal(t.title, "Parking garage with reserved bays");
  assert.match(t.statement, /What to produce/);
  assert.ok(!/rubric/.test(t.statement), "the comment is not part of the statement");
  assert.match(t.rubric, /^Entities: Garage/);
  assert.equal(s.timeBoxMinutes, 30);
  assert.equal(s.totalPoints, 3);

  const pub = publicSession(s);
  assert.equal((pub.items[0] as { rubric: string }).rubric, "", "the rubric is for Claude only");
  assert.match((pub.items[0] as { statement: string }).statement, /What to produce/);
});

test("the word after Practice N decides the kind: HLD is its own kind, and a plain Task table is still MySQL", () => {
  assert.equal(parseSession("practice-15.md", designNote("HLD", 15))?.kind, "hld");
  const mysql = designNote("LLD", 16).replace("LLD,", "MySQL,");
  assert.equal(parseSession("practice-16.md", mysql)?.kind, "mysql");
  const dsa = ["# 17. Practice 17: DSA, one problem", "", "| # | Problem | Level | Points | Start date | Start time | Status |", "|---|---|---|---|---|---|---|", "| Q1 | [1 Two Sum](https://leetcode.com/problems/two-sum/) | Easy | 3 | | | Not started |", ""].join("\n");
  assert.equal(parseSession("practice-17.md", dsa)?.kind, "dsa");
});

test("a design note with two problems keeps each one's own statement and rubric", () => {
  const md = designNote("HLD", 18, [
    { q: "Q1", title: "Notification fan-out for a news app", level: "Easy", points: 3 },
    { q: "Q2", title: "Ride matching across cities", level: "Hard", points: 8 },
  ]).replace(RUBRIC_1, RUBRIC_1.replace("Entities", "First problem entities")); // only the first rubric changes
  const s = parseSession("practice-18.md", md);
  assert.deepEqual(s?.items.map((t) => t.q), ["Q1", "Q2"]);
  const rubrics = (s?.items as { rubric: string }[]).map((t) => t.rubric.slice(0, 13));
  assert.deepEqual(rubrics, ["First problem", "Entities: Gar"]);
});

/* ----------------------------------- the check ----------------------------------- */

function runCheck(note: string, n: number, others: Record<number, string> = {}) {
  const dir = tmp();
  try {
    fs.writeFileSync(path.join(dir, `practice-${n}.md`), note);
    for (const [k, md] of Object.entries(others)) fs.writeFileSync(path.join(dir, `practice-${k}.md`), md);
    const r = spawnSync(process.execPath, ["scripts/practice-tools.mjs", "check", String(n)], { cwd: process.cwd(), env: { ...process.env, PRACTICE_NOTES_DIR: dir, PRACTICE_DRAW_FILE: path.join(dir, "no-draws.json") }, encoding: "utf8", timeout: 60_000 });
    return { code: r.status, out: `${r.stdout}${r.stderr}` };
  } finally {
    done(dir);
  }
}

test("the check passes a good LLD note without needing MySQL", () => {
  const r = runCheck(designNote("LLD"), 14);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /READY/);
  assert.match(r.out, /Q1: has a rubric/);
});

test("the check fails a note with no rubric, and one whose statement names a pattern", () => {
  const noRubric = designNote("LLD").replace(/<!-- rubric[\s\S]*?-->/, "");
  const bad = runCheck(noRubric, 14);
  assert.equal(bad.code, 1);
  assert.match(bad.out, /FAIL\s+Q1: add the hidden rubric/);

  const hinted = designNote("LLD").replace("A multi-storey garage", "Use the strategy pattern for a multi-storey garage");
  const warn = runCheck(hinted, 14);
  assert.match(warn.out, /WARN\s+Q1: the title or statement names "strategy pattern"/);
});

test("the check fails a problem that is the same system as one of a past session, in other words", () => {
  const past = designNote("LLD", 13, [{ q: "Q1", title: "Reserved bays in a parking garage", level: "Easy", points: 3 }]);
  const r = runCheck(designNote("LLD", 14), 14, { 13: past });
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /FAIL\s+Q1: "Parking garage with reserved bays" is the same system as "Reserved bays in a parking garage" in Practice 13/);
});

test("the check holds an HLD session to 4 problems and to 45 minutes each", () => {
  const rows = ["A", "B", "C", "D", "E"].map((x, i) => ({ q: `Q${i + 1}`, title: `Distinct system number ${x}${"xyz".repeat(i)}`, level: "Easy", points: 3 }));
  const r = runCheck(designNote("HLD", 14, rows), 14);
  assert.equal(r.code, 1);
  assert.match(r.out, /an HLD session has 1 to 4 items, found 5/);
});

/* --------------------------------- your work, kept --------------------------------- */

test("notes and a whiteboard are kept per task, and saving the notes alone leaves the whiteboard as it is", () => {
  const dir = tmp();
  try {
    const scene = JSON.stringify({ elements: [{ id: "a", type: "rectangle" }] });
    saveWork(14, "Q1", { text: "notes v1", scene }, dir, new Date("2026-12-18T10:00:00Z"));
    saveWork(14, "q1", { text: "notes v2" }, dir, new Date("2026-12-18T10:01:00Z"));
    assert.deepEqual(works(14, dir), { Q1: { text: "notes v2", scene } });
    saveWork(14, "Q1", { text: "notes v2", scene }, dir, new Date("2026-12-18T11:00:00Z"));
    assert.equal(readAnswers(14, dir).tasks.Q1.updatedAt, "2026-12-18T10:01:00.000Z", "the same work again changes nothing");
    saveWork(14, "Q1", { text: "", scene: "" }, dir);
    assert.deepEqual(works(14, dir), {}, "an emptied board and empty notes is no work");
  } finally {
    done(dir);
  }
});

test("reviews are kept in order with the question that was asked, and the oldest go past the limit", () => {
  const dir = tmp();
  try {
    const base = { question: "", verdict: "gaps" as const, summary: "The join drops customers with no orders.", good: ["The grouping is right."], issues: ["A LEFT JOIN keeps them."], next: "Try it on the customer with no orders." };
    addReview(13, "Q1", { ...base, question: "Why is Asha missing?" }, dir, new Date("2026-12-18T10:00:00Z"));
    addReview(13, "q1", { ...base, verdict: "on-track", issues: [] }, dir, new Date("2026-12-18T10:05:00Z"));
    const got = reviewsOf(13, dir).Q1;
    assert.deepEqual(got.map((r) => [r.question, r.verdict]), [["Why is Asha missing?", "gaps"], ["", "on-track"]]);
    assert.equal(got[0].at, "2026-12-18T10:00:00.000Z");
    for (let i = 0; i < MAX_REVIEWS + 3; i++) addReview(13, "Q1", { ...base, summary: `review ${i}` }, dir);
    const kept = reviewsOf(13, dir).Q1;
    assert.equal(kept.length, MAX_REVIEWS);
    assert.equal(kept[kept.length - 1].summary, `review ${MAX_REVIEWS + 2}`);
  } finally {
    done(dir);
  }
});

test("an answers file from before design sessions and reviews still reads, and a damaged review is dropped", () => {
  const dir = tmp();
  try {
    fs.writeFileSync(path.join(dir, "answers-9.json"), JSON.stringify({ session: 9, tasks: { Q1: { draft: "SELECT 1", updatedAt: "x", attempts: [], reviews: [{ verdict: "nonsense", summary: "x" }, { verdict: "gaps", summary: "ok", good: "not a list", issues: ["a", 3], next: 5 }] }, Q2: { draft: "SELECT 2", updatedAt: "y", attempts: [] } } }));
    const a = readAnswers(9, dir);
    assert.equal(a.tasks.Q2.scene, "");
    assert.deepEqual(a.tasks.Q2.reviews, []);
    assert.equal(a.tasks.Q1.reviews.length, 1, "the review with an unknown verdict is dropped");
    assert.deepEqual(a.tasks.Q1.reviews[0], { at: "", question: "", verdict: "gaps", summary: "ok", good: [], issues: ["a"], next: "" });
  } finally {
    done(dir);
  }
});

/* ----------------------------------- the review ----------------------------------- */

const design: ReviewInput = {
  kind: "lld",
  session: 14,
  sessionTitle: "LLD, one design problem",
  q: "Q1",
  title: "Parking garage with reserved bays",
  level: "Easy",
  statement: STATEMENT_1,
  question: "",
  design: { notes: "Classes: Garage, Floor, Bay, Ticket.\nA Bay knows if it is reserved.", scene: "", rubric: RUBRIC_1 },
  earlier: [],
};
const mysql: ReviewInput = {
  kind: "mysql",
  session: 13,
  sessionTitle: "MySQL, one task",
  q: "Q2",
  title: "Overdue library loans",
  level: "Easy",
  statement: "Return the `member` of every loan not returned within 14 days.",
  question: "Why is Bilal missing?",
  mysql: {
    sql: "SELECT m.name FROM loans l JOIN members m ON m.id = l.member_id WHERE l.returned_on IS NULL",
    schema: "CREATE TABLE members (id INT, name VARCHAR(20));",
    reference: "SELECT m.name FROM members m LEFT JOIN loans l ON l.member_id = m.id",
    orderMatters: false,
    run: { error: null, message: "2 of 3 expected rows match, and 1 row should not be there.", yours: { columns: ["name"], rows: [["Asha"], ["Chen"], ["Dev"]] }, expected: { columns: ["name"], rows: [["Asha"], ["Bilal"], ["Chen"]] }, missing: [["Bilal"]], extra: [["Dev"]] },
  },
  earlier: [{ question: "", verdict: "gaps", summary: "An inner join drops members with no loans." }],
};

test("the prompt carries the task, the candidate's work, the hidden reference and the rules against giving the answer away", () => {
  const p = reviewPrompt(design);
  assert.match(p, /Parking garage with reserved bays/);
  assert.match(p, /A Bay knows if it is reserved/);
  assert.match(p, /WHAT A STRONG ANSWER COVERS \(for you only/);
  assert.match(p, /Entities: Garage, Floor, Bay/);
  assert.match(p, /Coach, do not solve/);
  assert.match(p, /Never mention a reference, a rubric, a key or a hidden list/);
  assert.match(p, /THEIR QUESTION: none/);
  assert.match(p, /too little written to judge an approach[\s\S]*never "off-track"/);
  assert.ok(!/YOU ALREADY TOLD THEM/.test(p), "no earlier checks, no section for them");

  const q = reviewPrompt(mysql);
  assert.match(q, /THEIR QUERY/);
  assert.match(q, /2 of 3 expected rows match/);
  assert.match(q, /Expected rows their query does not return:\nname\nBilal/);
  assert.match(q, /Rows their query returns that should not be there:\nname\nDev/);
  assert.match(q, /REFERENCE QUERY \(for you only/);
  assert.match(q, /LEFT JOIN loans/);
  assert.match(q, /THEIR QUESTION: Why is Bilal missing\?/);
  assert.match(q, /YOU ALREADY TOLD THEM[\s\S]*An inner join drops members with no loans/);
  assert.match(q, /Do not write the corrected query/);
});

test("an HLD review is given the whiteboard as words, not as JSON", () => {
  const scene = JSON.stringify({
    elements: [
      { id: "a", type: "rectangle", x: 0, y: 0, width: 100, height: 60 },
      { id: "t1", type: "text", text: "API gateway", containerId: "a", x: 10, y: 10, width: 80, height: 20 },
      { id: "b", type: "rectangle", x: 300, y: 0, width: 100, height: 60 },
      { id: "t2", type: "text", text: "Booking service", containerId: "b", x: 310, y: 10, width: 80, height: 20 },
      { id: "r", type: "arrow", x: 100, y: 30, width: 200, height: 0, points: [[0, 0], [200, 0]], startBinding: { elementId: "a" }, endBinding: { elementId: "b" } },
    ],
  });
  const p = reviewPrompt({ ...design, kind: "hld", design: { notes: "10k requests per second", scene, rubric: "Gateway, service, cache." } });
  assert.match(p, /10k requests per second/);
  assert.match(p, /API gateway/);
  assert.match(p, /Booking service/);
  assert.ok(!/"elements"/.test(p), "the drawing is described, not pasted");
});

test("only the last two earlier checks go into the prompt", () => {
  const earlier = [1, 2, 3, 4].map((i) => ({ question: "", verdict: "gaps" as const, summary: `told you number ${i}` }));
  const p = reviewPrompt({ ...design, earlier });
  assert.ok(!/told you number 2/.test(p));
  assert.match(p, /told you number 3/);
  assert.match(p, /told you number 4/);
});

test("a review answer is checked: the verdict, the summary and a next step must be there, and a verdict of gaps needs an issue", () => {
  const good = { verdict: "gaps", summary: "The join drops members with no loans, so Bilal never appears.", good: ["The filter is right."], issues: ["Use a join that keeps every member."], next: "Change the join and run it again." };
  const ok = validateReview(good);
  assert.ok(ok.ok && ok.value.verdict === "gaps");

  assert.ok(!validateReview({ ...good, verdict: "great" }).ok);
  assert.ok(!validateReview({ ...good, summary: "ok" }).ok);
  assert.ok(!validateReview({ ...good, next: "" }).ok);
  assert.ok(!validateReview({ ...good, issues: [] }).ok, "gaps with nothing to fix is not an answer");
  assert.ok(validateReview({ ...good, verdict: "on-track", issues: [] }).ok);
  assert.ok(!validateReview({ ...good, good: "not a list" }).ok);
  assert.ok(!validateReview("text").ok);
});

test("an answer that is merely too long is cut, not thrown away", () => {
  const long = "x".repeat(3000);
  const r = validateReview({ verdict: "gaps", summary: long, good: ["a", "b", "c", "d", "e", "f"], issues: Array.from({ length: 9 }, () => long), next: long });
  assert.ok(r.ok);
  if (r.ok) {
    assert.ok(r.value.summary.length <= 900 && r.value.next.length <= 360);
    assert.equal(r.value.good.length, 4);
    assert.equal(r.value.issues.length, 6);
    assert.ok(r.value.issues.every((i) => i.length <= 420));
  }
});

test("reviewApproach asks again once with the reasons, keeps the question, and gives up after two bad answers", async () => {
  const answers = ["not json at all", JSON.stringify({ verdict: "on-track", summary: "A sound design that covers the stated rules.", good: ["Responsibilities are clear."], issues: [], next: "Add the exit flow code." })];
  const prompts: string[] = [];
  const res = await reviewApproach({ ...design, question: "Is Ticket needed?" }, { ask: async (p) => (prompts.push(p), answers.shift()!) });
  assert.ok(res.ok);
  if (res.ok) {
    assert.equal(res.value.verdict, "on-track");
    assert.equal(res.value.question, "Is Ticket needed?");
  }
  assert.equal(prompts.length, 2);
  assert.match(prompts[1], /Your previous answer was rejected/);

  const bad = await reviewApproach(design, { ask: async () => "still nothing" });
  assert.ok(!bad.ok);
});
