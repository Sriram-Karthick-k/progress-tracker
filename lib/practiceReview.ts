// Asking Claude whether the approach of a practice task is sound (server-only, but pure: Claude is passed in).
//
// It is one question to the user's own `claude` with no tools (lib/claudeAsk.ts). The prompt holds the task, what the
// candidate has written so far and, as ground truth for Claude only, the reference query of a MySQL task or what a
// strong answer covers for an LLD / HLD task. The reply is a small JSON object (how the approach stands, what works,
// what to fix, one next step) that is checked and kept in data/practice/answers-<n>.json (lib/practiceAnswers.ts).
// Claude is told to coach, not to hand over the answer, and never to mention that a reference exists.

import { askValidated } from "./claudeAsk";
import { workspaceView } from "./interviewScene";
import type { Validation } from "./interviewValidate";
import type { Review, ReviewVerdict } from "./practiceAnswers";
import { REVIEW_VERDICTS } from "./practiceAnswers";

export type ReviewKind = "mysql" | "lld" | "hld";
/** The longest question a person may add to a check. */
export const QUESTION_MAX = 600;

/** A result grid as plain text: the columns, then the first rows. */
export type GridText = { columns: string[]; rows: string[][] };

export type MysqlWork = {
  sql: string;
  schema: string;
  reference: string;
  orderMatters: boolean;
  /** What happened when the query ran against the data now: null when MySQL was not running. */
  run: { error: string | null; message: string; yours: GridText | null; expected: GridText | null; missing: string[][]; extra: string[][] } | null;
};
export type DesignWork = { notes: string; scene: string; rubric: string };

export type ReviewInput = {
  kind: ReviewKind;
  session: number;
  sessionTitle: string;
  q: string;
  title: string;
  level: string;
  statement: string;
  /** What the person asked on top of the check; empty for a plain check. */
  question: string;
  mysql?: MysqlWork;
  design?: DesignWork;
  /** Their last reviews of this task, oldest first: only a few are used, so a follow-up question makes sense. */
  earlier: Pick<Review, "question" | "verdict" | "summary">[];
};

const ROWS_SHOWN = 12;
const EARLIER_SHOWN = 2;

function gridText(g: GridText | null): string {
  if (!g) return "(nothing)";
  if (!g.columns.length) return "(no columns)";
  const rows = g.rows.slice(0, ROWS_SHOWN).map((r) => r.join(" | "));
  const more = g.rows.length > ROWS_SHOWN ? [`... and ${g.rows.length - ROWS_SHOWN} more rows`] : [];
  return [g.columns.join(" | "), ...(rows.length ? rows : ["(no rows)"]), ...more].join("\n");
}

const fence = (lang: string, body: string) => ["```" + lang, body.trim(), "```"].join("\n");

function mysqlSection(w: MysqlWork): string[] {
  const out = ["TABLES AND DATA (MySQL 8.4):", fence("sql", w.schema), "", "THEIR QUERY (what is in the editor now):", fence("sql", w.sql), ""];
  if (!w.run) out.push("The query was not run: MySQL was not running. Judge it by reading it against the data above.", "");
  else if (w.run.error) out.push("WHEN IT RAN, MySQL (or the app) answered with an error:", w.run.error, "");
  else {
    out.push(`WHEN IT RAN: ${w.run.message}${w.orderMatters ? " (the order of the rows counts for this task)" : ""}`, "Their output:", gridText(w.run.yours), "");
    if (w.run.missing.length) out.push("Expected rows their query does not return:", gridText({ columns: w.run.expected?.columns ?? [], rows: w.run.missing }), "");
    if (w.run.extra.length) out.push("Rows their query returns that should not be there:", gridText({ columns: w.run.yours?.columns ?? [], rows: w.run.extra }), "");
  }
  out.push("EXPECTED OUTPUT (the candidate can see this in the app):", gridText(w.run?.expected ?? null), "");
  out.push("REFERENCE QUERY (for you only. It is correct. Never quote it or write one like it unless the candidate's question asks outright to be shown the answer):", fence("sql", w.reference), "");
  return out;
}

function designSection(kind: "lld" | "hld", w: DesignWork): string[] {
  const written = workspaceView({ kind: kind === "hld" ? "canvas" : "text", content: kind === "hld" ? w.scene : w.notes, text: kind === "hld" ? w.notes : undefined });
  return [
    kind === "hld" ? "WHAT THEY HAVE SO FAR (notes, and the whiteboard described in words, drawn by hand so it may be rough):" : "WHAT THEY HAVE SO FAR (their notes and class sketch, exactly as written):",
    written.trim() ? written.trim() : "(nothing yet)",
    "",
    "WHAT A STRONG ANSWER COVERS (for you only. Use it to see what is missing; never quote it or say that such a list exists):",
    w.rubric.trim() || "(not written: judge by what a strong engineer would cover for this problem)",
    "",
  ];
}

const RULES: Record<ReviewKind, string[]> = {
  mysql: [
    "- Judge the approach and the result, not the style. Run their query in your head against the data above, including the edge cases that data holds (NULLs, ties, duplicates, groups or customers with no rows).",
    "- A query can give the right rows on this data and still be wrong in general (it relies on the order of rows, an inner join drops rows it should keep, NULLs are handled by luck, a window has no ORDER BY). Name that as an issue and use \"gaps\", not \"on-track\".",
    "- Coach, do not solve: point at the clause or condition that is wrong and say what it must achieve. Do not write the corrected query.",
  ],
  lld: [
    "- Judge: the entities and who owns which responsibility, the relationships, the interfaces, whether a pattern is used because the requirements need it (not name-dropped), how the design absorbs the changes the problem hints at, and concurrency or error handling where the problem needs it.",
    "- Check that their class sketch and their text agree with each other, and that nothing the problem asks for is left out.",
    "- Coach, do not solve: say what is missing or wrong and why it matters. Do not write the whole design for them.",
  ],
  hld: [
    "- Judge: requirements and numbers (users, requests per second, storage), the API, the data model, the main components and how a request flows through them, and how it scales and fails (caching, queues, sharding, replication, consistency, bottlenecks).",
    "- The whiteboard is described in words from what they drew, so a missing arrow or label may be a drawing gap; judge the design, not the drawing.",
    "- Coach, do not solve: say what is missing or wrong and why it matters. Do not draw the architecture for them.",
  ],
};

export function reviewPrompt(input: ReviewInput, rejected?: string[]): string {
  const what = input.kind === "mysql" ? "a MySQL query task" : input.kind === "lld" ? "a low-level design problem (classes, interfaces, patterns)" : "a high-level design problem (architecture, data, scale)";
  const earlier = input.earlier.slice(-EARLIER_SHOWN);
  const lines = [
    `You are a senior backend engineer coaching a developer who is practising for job interviews. They are working on ${what} and ask you to check their approach.`,
    "",
    `THE TASK (Practice ${input.session}, ${input.q}, ${input.level || "no level"}): ${input.title}`,
    input.statement.trim(),
    "",
    ...(input.kind === "mysql" && input.mysql ? mysqlSection(input.mysql) : input.design ? designSection(input.kind === "hld" ? "hld" : "lld", input.design) : []),
    ...(earlier.length ? ["YOU ALREADY TOLD THEM (earlier checks of this task, oldest first):", ...earlier.map((e) => `- ${e.verdict}${e.question ? `, asked "${e.question}"` : ""}: ${e.summary}`), ""] : []),
    input.question.trim() ? `THEIR QUESTION: ${input.question.trim()}` : "THEIR QUESTION: none, they want a plain check of where they stand.",
    "",
    "How to answer:",
    ...RULES[input.kind],
    "- Judge only what is written; do not guess what they meant. If there is too little written to judge an approach, say what is there, give \"gaps\" (never \"off-track\": that is for an approach that is wrong, not one that has barely begun) and make the next step what to write first.",
    "- Praise only what is really right. Never pad. Never mention a reference, a rubric, a key or a hidden list.",
    "- If their question is a question, answer it first, directly, in the summary.",
    "",
    "Verdicts: \"on-track\" is a sound approach where what is left is small; \"gaps\" is the right direction but something important is missing or wrong; \"off-track\" is an approach that will not solve it or misses what is asked.",
    "",
    'Answer with one JSON object and nothing else: {"verdict":"on-track|gaps|off-track","summary":"...","good":["..."],"issues":["..."],"next":"..."}',
    "- summary: 1 to 4 sentences.",
    "- good: up to 4 short items, only what is really right; an empty list when nothing is yet.",
    "- issues: up to 6 items, the most important first; each names the exact place and what is wrong or missing. Empty only when the verdict is \"on-track\".",
    "- next: one concrete next step, in one sentence.",
    "Plain text inside the strings: backticks around code names are fine, but no markdown headings, bullets or code blocks.",
  ];
  if (rejected?.length) lines.push("", "Your previous answer was rejected for these reasons:", ...rejected.slice(0, 6).map((r) => `- ${r}`), "Fix every one of them and answer again with the complete JSON object.");
  return lines.join("\n");
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const clamp = (s: string, max: number) => {
  const t = s.replace(/[ \t]+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
};

function list(raw: unknown, max: number, each: number): string[] | null {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw) || raw.some((x) => typeof x !== "string")) return null;
  return (raw as string[]).map((s) => clamp(s, each)).filter(Boolean).slice(0, max);
}

/** The structure of an answer is checked; a reply that is merely too long is cut, not thrown away. */
export function validateReview(raw: unknown): Validation<Omit<Review, "at" | "question">> {
  if (!isObject(raw)) return { ok: false, errors: ["The answer must be a JSON object with verdict, summary, good, issues and next."] };
  const errors: string[] = [];
  const verdict = raw.verdict as ReviewVerdict;
  if (!REVIEW_VERDICTS.includes(verdict)) errors.push('verdict must be one of "on-track", "gaps" or "off-track"');
  const summary = typeof raw.summary === "string" ? clamp(raw.summary, 900) : "";
  if (summary.length < 15) errors.push("summary must be 1 to 4 sentences of text");
  const good = list(raw.good, 4, 280);
  if (good === null) errors.push("good must be a list of strings");
  const issues = list(raw.issues, 6, 420);
  if (issues === null) errors.push("issues must be a list of strings");
  const next = typeof raw.next === "string" ? clamp(raw.next, 360) : "";
  if (next.length < 5) errors.push("next must be one sentence");
  if (verdict !== "on-track" && REVIEW_VERDICTS.includes(verdict) && issues && !issues.length) errors.push(`a verdict of "${verdict}" needs at least one issue`);
  return errors.length ? { ok: false, errors } : { ok: true, value: { verdict, summary, good: good!, issues: issues!, next } };
}

/** One check of the approach: the answer, or why Claude could not give a usable one. */
export async function reviewApproach(input: ReviewInput, deps: { ask: (prompt: string) => Promise<string> }): Promise<Validation<Review>> {
  const res = await askValidated(deps, (rejected) => reviewPrompt(input, rejected), validateReview);
  if (!res.ok) return res;
  return { ok: true, value: { ...res.value, at: "", question: input.question.trim() } };
}
