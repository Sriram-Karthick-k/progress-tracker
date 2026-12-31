// Asking Claude whether the approach of a practice task is sound (server-only, but pure: Claude is passed in).
//
// It is one question to the user's own `claude` with no tools (lib/claude/claudeAsk.ts). The prompt holds the task, what the
// candidate has written so far and, as ground truth for Claude only, the reference query of a MySQL task or what a
// strong answer covers for an LLD / HLD task. The reply is a small JSON object (how the approach stands, what works,
// what to fix, one next step) that is checked and kept in data/practice/answers-<n>.json (lib/practice/practiceAnswers.ts).
// Claude is told to coach, not to hand over the answer, and never to mention that a reference exists.

import { askValidated } from "../claude/claudeAsk";
import { loadLabels, renderPrompt } from "../claude/promptFile";
import { workspaceView } from "../interview/interviewScene";
import type { Validation } from "../interview/interviewValidate";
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

// The words of the prompt are in content/prompts/practice/review.md (and review-parts.md); what is built here is only the parts made from data.
type Labels = Record<string, string>;

function mysqlSection(w: MysqlWork, L: Labels): string[] {
  const out = [L.tablesHeading, fence("sql", w.schema), "", L.yourQueryHeading, fence("sql", w.sql), ""];
  if (!w.run) out.push(L.notRun, "");
  else if (w.run.error) out.push(L.ranWithError, w.run.error, "");
  else {
    out.push(`${L.ranHeading} ${w.run.message}${w.orderMatters ? ` ${L.orderCounts}` : ""}`, L.yourOutputHeading, gridText(w.run.yours), "");
    if (w.run.missing.length) out.push(L.missingRowsHeading, gridText({ columns: w.run.expected?.columns ?? [], rows: w.run.missing }), "");
    if (w.run.extra.length) out.push(L.extraRowsHeading, gridText({ columns: w.run.yours?.columns ?? [], rows: w.run.extra }), "");
  }
  out.push(L.expectedHeading, gridText(w.run?.expected ?? null), "");
  out.push(L.referenceHeading, fence("sql", w.reference), "");
  return out;
}

function designSection(kind: "lld" | "hld", w: DesignWork, L: Labels): string[] {
  const written = workspaceView({ kind: kind === "hld" ? "canvas" : "text", content: kind === "hld" ? w.scene : w.notes, text: kind === "hld" ? w.notes : undefined });
  return [kind === "hld" ? L.hldWorkHeading : L.lldWorkHeading, written.trim() ? written.trim() : L.nothingYet, "", L.rubricHeading, w.rubric.trim() || L.rubricMissing, ""];
}

export function reviewPrompt(input: ReviewInput, rejected?: string[]): string {
  const L = loadLabels("practice/review-parts");
  const earlier = input.earlier.slice(-EARLIER_SHOWN);
  const work = input.kind === "mysql" && input.mysql ? mysqlSection(input.mysql, L) : input.design ? designSection(input.kind === "hld" ? "hld" : "lld", input.design, L) : [];
  return renderPrompt("practice/review", {
    kind: input.kind,
    session: input.session,
    q: input.q,
    level: input.level || L.levelNone,
    title: input.title,
    statement: input.statement.trim(),
    work: work.join("\n"),
    earlier: earlier.length ? [L.earlierHeading, ...earlier.map((e) => `- ${e.verdict}${e.question ? `, asked "${e.question}"` : ""}: ${e.summary}`), ""].join("\n") : "",
    question: input.question.trim() || L.noQuestion,
    rejected: rejected?.length ? ["", L.rejectedHeading, ...rejected.slice(0, 6).map((r) => `- ${r}`), L.rejectedFix].join("\n") : "",
  });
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
