// Parses a practice note (content/notes/practice/practice-<N>.md). Pure: no imports, so the app
// (lib/practice/practice.ts) and the helper script (scripts/practice-tools.mjs) share exactly one parser.
//
// What a practice note must look like is written down in content/notes/practice/overview.md.
// One folder, one numbering, four kinds of session. A table with a Problem column is DSA; otherwise the word after
// "Practice N:" in the title (MySQL, LLD or HLD) decides, and MySQL is the default:
//
//   DSA    # <N>. Practice <N>: DSA, <description>
//          | # | Problem | Level | Points | Start date | Start time | Status |     a LeetCode problem per row
//          **Practice day: YYYY-MM-DD.** Time box: 2 hours 30 minutes in total, 26 points.
//          A DSA session is blind: the note never says what kind of problem anything is.
//
//   Either kind can carry one more line, written by the app and never by hand: "**Completed: YYYY-MM-DD.**",
//   the day you marked the whole session completed (items stay as they are; see setCompleted).
//
//   MySQL  # <N>. Practice <N>: MySQL, <description>
//          | # | Task | Level | Points | Start date | Start time | Status |        a query task per row
//          then one "## Q1. <title> (Easy, 3 points)" section per task: the statement, an optional
//          "Order: matters", a ```sql schema fence, and the reference query hidden in <!-- solution ... -->.
//
//   LLD / HLD   # <N>. Practice <N>: LLD, <description>      (or HLD)
//          the same table as MySQL (a Task column), then one "## Q1. <title>" section per design problem: the
//          statement, and what a strong answer covers hidden in <!-- rubric ... -->. The answer is written in
//          the app (a class sketch for LLD, a whiteboard and notes for HLD) and Claude can review it.

export const PRACTICE_STATUSES = ["Not started", "In progress", "Solved", "Failed", "Skipped"] as const;
export type PracticeStatus = (typeof PRACTICE_STATUSES)[number];
export type Level = "Easy" | "Medium" | "Hard";

type Row = {
  q: string; // "Q1"
  title: string;
  level: Level | "";
  points: number;
  startDate: string;
  startTime: string;
  status: PracticeStatus;
};

export type DsaProblem = Row & {
  number: number | null; // LeetCode number
  url: string;
  slug: string; // LeetCode URL slug
  /** Set by the server for the browser (lib/practice/practice.ts browserSession): you solved this before (imported or swapped out), so the tracker's Done is not a solve of this session. */
  solvedBefore?: boolean;
};

export type SqlTask = Row & {
  statement: string; // markdown, without the schema and the solution
  schema: string; // SQL that creates and fills the tables (server only: emptied by publicSession)
  solution: string; // the reference query (server only: emptied by publicSession)
  orderMatters: boolean;
};

/** An LLD or HLD problem: a question to answer with a design, which no program can mark. */
export type DesignTask = Row & {
  statement: string; // markdown: the scenario and what the design must cover
  rubric: string; // what a strong answer covers, for the review only (server only: emptied by publicSession)
};

type Meta = {
  n: number;
  title: string;
  file: string; // "practice-2.md"
  day: string | null; // "2026-11-27"
  completedOn: string | null; // "2026-12-14" once the whole session is marked completed
  timeBoxMinutes: number | null;
  totalPoints: number;
};

export type DsaSession = Meta & { kind: "dsa"; items: DsaProblem[] };
export type SqlSession = Meta & { kind: "mysql"; items: SqlTask[] };
export type LldSession = Meta & { kind: "lld"; items: DesignTask[] };
export type HldSession = Meta & { kind: "hld"; items: DesignTask[] };
export type DesignSession = LldSession | HldSession;
export type Session = DsaSession | SqlSession | DesignSession;
export type PracticeItem = DsaProblem | SqlTask | DesignTask;
export type SessionKind = Session["kind"];
/** How many items one session may have, per kind. */
export const SESSION_MAX: Record<SessionKind, number> = { dsa: 25, mysql: 12, lld: 6, hld: 4 };
/** Minutes of the default time box per item, per kind. */
export const MINUTES_PER_ITEM: Record<SessionKind, number> = { dsa: 30, mysql: 15, lld: 30, hld: 45 };
export const isDesign = (s: { kind: SessionKind }): s is DesignSession => s.kind === "lld" || s.kind === "hld";

/** Splits a table row into raw cells (keeping their spacing), honouring \| inside a cell. */
function rawCells(line: string): string[] {
  const t = line.trim();
  const body = t.startsWith("|") ? t.slice(1) : t;
  const cells: string[] = [];
  let cur = "";
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (c === "\\" && body[i + 1] === "|") {
      cur += "\\|";
      i++;
    } else if (c === "|") {
      cells.push(cur);
      cur = "";
    } else cur += c;
  }
  if (cur.trim() !== "" || !t.endsWith("|")) cells.push(cur);
  return cells;
}

const cellText = (raw: string) => raw.trim();
const isRow = (l: string) => /^\s*\|.*\|\s*$/.test(l);
const isSep = (l: string) => /^\s*\|[\s:|-]+\|\s*$/.test(l) && l.includes("-");

type Table = { header: string[]; rows: { line: number; cells: string[] }[] };

function tables(lines: string[]): Table[] {
  const out: Table[] = [];
  let inFence = false;
  for (let i = 0; i < lines.length; i++) {
    if (/^\s*(`{3,}|~{3,})/.test(lines[i])) inFence = !inFence;
    if (inFence || !isRow(lines[i]) || !isSep(lines[i + 1] ?? "")) continue;
    const t: Table = { header: rawCells(lines[i]).map((c) => cellText(c).toLowerCase()), rows: [] };
    let j = i + 2;
    while (j < lines.length && isRow(lines[j])) {
      t.rows.push({ line: j, cells: rawCells(lines[j]) });
      j++;
    }
    out.push(t);
    i = j - 1;
  }
  return out;
}

const col = (t: Table, ...names: string[]) => t.header.findIndex((h) => names.includes(h));
/** The column holding what each row is: a LeetCode "Problem" (DSA) or a "Task" (MySQL). */
const subjectCol = (t: Table) => (col(t, "problem") >= 0 ? col(t, "problem") : col(t, "task"));

export function normStatus(s: string): PracticeStatus {
  const x = s.trim().toLowerCase();
  if (/^(solved|done|accepted|ac)$/.test(x)) return "Solved";
  if (/^(in progress|started|working)$/.test(x)) return "In progress";
  if (/^failed?$/.test(x)) return "Failed";
  if (/^skipped?$/.test(x)) return "Skipped";
  return "Not started";
}

const normLevel = (s: string): Level | "" => {
  const x = s.trim().toLowerCase();
  return x === "easy" ? "Easy" : x === "medium" ? "Medium" : x === "hard" ? "Hard" : "";
};

/** The time box of a note, in minutes: "Time box: 2 hours 30 minutes in total, ..." or "1 week", "7 days"; null for "none" or no line. */
function minutesOf(text: string): number | null {
  const line = text.match(/time box:([^\n]*)/i)?.[1] ?? "";
  const head = line.split(/[,.]|\bin total\b/i)[0]; // only the duration, not "26 points" after it
  const n = (unit: string) => Number(head.match(new RegExp(`(\\d+)\\s*(?:${unit})\\b`, "i"))?.[1] ?? 0);
  const min = n("weeks?") * 10080 + n("days?") * 1440 + n("hours?|hrs?") * 60 + n("minutes?|mins?");
  return min > 0 ? min : null;
}

const COMPLETED_LINE = /^\*\*Completed:\s*(\d{4}-\d{2}-\d{2})\.?\*\*[ \t\r]*$/;

/** The day the whole session was marked completed, from its "**Completed: YYYY-MM-DD.**" line; null when it was not. */
function completedOf(text: string): string | null {
  for (const l of text.split("\n")) {
    const m = l.match(COMPLETED_LINE);
    if (m) return m[1];
  }
  return null;
}

/**
 * Marks the whole session completed on `day` (YYYY-MM-DD), or reopens it (`null`): one "**Completed: …**" paragraph
 * right after the "Practice day" line. Rows are never touched. Returns the new markdown.
 */
export function setCompleted(markdown: string, day: string | null): string {
  const nl = markdown.includes("\r\n") ? "\r\n" : "\n";
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const old = lines.findIndex((l) => COMPLETED_LINE.test(l));
  if (old >= 0) {
    // the blank line that separated it goes too, so reopening leaves the note as it was
    const alone = lines[old - 1] === "" && (lines[old + 1] === "" || lines[old + 1] === undefined);
    lines.splice(alone ? old - 1 : old, alone ? 2 : 1);
  }
  if (day !== null) {
    const facts = lines.findIndex((l) => /(?:practice|contest|session) day/i.test(l));
    const at = (facts >= 0 ? facts : lines.findIndex((l) => /^#\s+/.test(l))) + 1;
    const next = lines[at];
    lines.splice(at, 0, "", `**Completed: ${day}.**`, ...(next === undefined || next === "" ? [] : [""]));
  }
  return lines.join(nl);
}

/** The hardest level a new session may have, as the user picks it when creating one ("hard" is the usual easy-to-hard ramp). */
export const CEILINGS = ["easy", "medium", "hard"] as const;
export type Ceiling = (typeof CEILINGS)[number];
export const CEILING_LABEL: Record<Ceiling, string> = { easy: "Easy only", medium: "Up to Medium", hard: "Up to Hard" };
const RANK: Record<Level | Ceiling, number> = { Easy: 0, easy: 0, Medium: 1, medium: 1, Hard: 2, hard: 2 };
/** True when a problem of this level is no harder than the ceiling (a missing level is never within it). */
export function levelWithinCeiling(level: Level | "", ceiling: Ceiling): boolean {
  return level !== "" && RANK[level] <= RANK[ceiling];
}
/** True when no row of the session is harder than the ceiling. */
export function withinCeiling(s: Session, ceiling: Ceiling): boolean {
  return s.items.every((p) => levelWithinCeiling(p.level, ceiling));
}

const MIN_DAY = 1440;
/** The time box a user may ask for when creating a session: 5 minutes to 60 days. */
export const MIN_BOX_MINUTES = 5;
export const MAX_BOX_MINUTES = 60 * MIN_DAY;
const plural = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"}`;

/** 10080 -> "1 week", 4320 -> "3 days", 150 -> "2 hours 30 minutes": the words a Time box line uses. */
export function formatTimeBox(min: number): string {
  if (min >= 10080 && min % 10080 === 0) return plural(min / 10080, "week");
  if (min >= MIN_DAY && min % MIN_DAY === 0) return plural(min / MIN_DAY, "day");
  const h = Math.floor(min / 60);
  const m = min % 60;
  return [h ? plural(h, "hour") : "", m ? plural(m, "minute") : ""].filter(Boolean).join(" ");
}

/** A time box of a day or more is a deadline counted from the practice day (a weekly challenge), not a stopwatch. */
export const isLongBox = (min: number | null): min is number => min !== null && min >= MIN_DAY;

/** When a long time box ends: the practice day's midnight plus the box ("Practice day 12-12" + 7 days ends 12-19 00:00). */
export function dueAt(day: string | null, min: number | null): Date | null {
  if (!day || !isLongBox(min)) return null;
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d, 0, min, 0, 0); // Date rolls the minutes over into days
}

/** One "## Q<k>. ..." section of a MySQL note: its statement, schema, solution and ordering rule. */
function parseSection(body: string): Pick<SqlTask, "statement" | "schema" | "solution" | "orderMatters"> {
  let schema = "";
  let solution = "";
  let rest = body;

  // the reference query is hidden from the Notebook inside an HTML comment: <!-- solution ... -->
  rest = rest.replace(/<!--\s*solution\b([\s\S]*?)-->/i, (_, sql: string) => {
    solution = sql.trim();
    return "";
  });
  // fenced blocks: ```sql schema and (alternatively) ```sql solution
  rest = rest.replace(/```sql\s+(schema|solution)[^\n]*\n([\s\S]*?)```/gi, (_, kind: string, sql: string) => {
    if (kind.toLowerCase() === "schema") schema = schema ? schema + "\n" + sql.trim() : sql.trim();
    else if (!solution) solution = sql.trim();
    return "";
  });

  const orderMatters = /\border:\s*matters\b/i.test(rest); // on its own line, or inside a sentence
  const statement = rest
    .replace(/^\s*order:.*$/gim, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return { statement, schema, solution, orderMatters };
}

/** One "## Q<k>. ..." section of an LLD or HLD note: the statement, and the rubric hidden in <!-- rubric ... -->. */
function parseDesign(body: string): Pick<DesignTask, "statement" | "rubric"> {
  let rubric = "";
  const rest = body.replace(/<!--\s*rubric\b([\s\S]*?)-->/i, (_, text: string) => {
    rubric = text.trim();
    return "";
  });
  return { statement: rest.replace(/\n{3,}/g, "\n\n").trim(), rubric };
}

/** The sections of a note by their "## Q<k>" heading (a code fence may contain "##", so fenced lines are skipped). */
function sectionsOf(lines: string[]): Map<string, string> {
  const sections = new Map<string, string>();
  let cur: string | null = null;
  let buf: string[] = [];
  let inFence = false;
  const flush = () => {
    if (cur) sections.set(cur, buf.join("\n"));
    buf = [];
  };
  for (const l of lines) {
    if (/^\s*(`{3,}|~{3,})/.test(l)) inFence = !inFence;
    const hm = !inFence ? l.match(/^##\s+(Q\d+)\b/i) : null;
    if (hm) {
      flush();
      cur = hm[1].toUpperCase();
    } else if (cur) buf.push(l);
  }
  flush();
  return sections;
}

/** The session in `markdown`, or null if this note is not one (no "Practice N" title, or no problem / task table). */
export function parseSession(file: string, markdown: string): Session | null {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const h1 = lines.find((l) => /^#\s+/.test(l));
  const tm = h1?.match(/^#\s+(?:\d+\.\s*)?Practice\s+(\d+)\s*(?:[:\-–—]\s*(.*))?$/i);
  if (!tm) return null;
  const pt = tables(lines).find((t) => subjectCol(t) >= 0 && col(t, "level") >= 0);
  if (!pt) return null;

  const named = (tm[2] ?? "").trim().match(/^(lld|hld)\b/i)?.[1].toLowerCase() as "lld" | "hld" | undefined;
  const kind: SessionKind = col(pt, "problem") >= 0 ? "dsa" : (named ?? "mysql");
  const cSubject = subjectCol(pt);
  const cQ = col(pt, "#", "q");
  const cLevel = col(pt, "level");
  const cPoints = col(pt, "points");
  const cDate = col(pt, "start date");
  const cTime = col(pt, "start time");
  const cStatus = col(pt, "status");

  const common = (r: { cells: string[] }, i: number): Row & { subject: string } => ({
    q: (cQ >= 0 ? cellText(r.cells[cQ] ?? "") : "") || `Q${i + 1}`,
    subject: cellText(r.cells[cSubject] ?? ""),
    title: "",
    level: normLevel(cellText(r.cells[cLevel] ?? "")),
    points: cPoints >= 0 ? Number.parseInt(cellText(r.cells[cPoints] ?? ""), 10) || 0 : 0,
    startDate: cDate >= 0 ? cellText(r.cells[cDate] ?? "") : "",
    startTime: cTime >= 0 ? cellText(r.cells[cTime] ?? "") : "",
    status: cStatus >= 0 ? normStatus(cellText(r.cells[cStatus] ?? "")) : "Not started",
  });

  const day = markdown.match(/(?:practice|contest|session) day:?\s*\**\s*(\d{4}-\d{2}-\d{2})/i)?.[1] ?? null;
  const meta = (items: Row[]): Meta => ({
    n: Number(tm[1]),
    title: (tm[2] ?? "").trim().replace(/\.$/, "") || `Practice ${tm[1]}`,
    file,
    day,
    completedOn: completedOf(markdown),
    timeBoxMinutes: minutesOf(markdown),
    totalPoints: items.reduce((s, p) => s + p.points, 0),
  });

  if (kind === "dsa") {
    const items: DsaProblem[] = pt.rows.map((r, i) => {
      const { subject, ...row } = common(r, i);
      const link = subject.match(/\[([^\]]*)\]\(([^)]*)\)/);
      const label = (link ? link[1] : subject).trim();
      const nm = label.match(/^(\d+)\.?\s+(.*)$/);
      const url = link ? link[2].trim() : "";
      return {
        ...row,
        number: nm ? Number(nm[1]) : null,
        title: nm ? nm[2] : label,
        url,
        slug: url.split("/problems/")[1]?.split("/")[0] ?? "",
      };
    });
    return items.length ? { kind, ...meta(items), items } : null;
  }

  const sections = sectionsOf(lines);
  if (kind === "lld" || kind === "hld") {
    const designs: DesignTask[] = pt.rows.map((r, i) => {
      const { subject, ...row } = common(r, i);
      return { ...row, title: subject, ...parseDesign(sections.get(row.q.toUpperCase()) ?? "") };
    });
    return designs.length ? { kind, ...meta(designs), items: designs } : null;
  }
  const items: SqlTask[] = pt.rows.map((r, i) => {
    const { subject, ...row } = common(r, i);
    return { ...row, title: subject, ...parseSection(sections.get(row.q.toUpperCase()) ?? "") };
  });
  return items.length ? { kind, ...meta(items), items } : null;
}

/** A session safe to send to the browser: a MySQL task keeps its statement but not the schema or the reference query, a design task not its rubric. */
export function publicSession(s: Session): Session {
  if (s.kind === "mysql") return { ...s, items: s.items.map((t) => ({ ...t, schema: "", solution: "" })) };
  if (s.kind === "lld" || s.kind === "hld") return { ...s, items: s.items.map((t) => ({ ...t, rubric: "" })) };
  return s;
}

/**
 * Rewrites the Status / Start date / Start time cells of one row (and, with `problem`, its Problem cell: the markdown link of a
 * swapped-in LeetCode problem); returns the new markdown, or null if the row or column is missing.
 */
export function setRowCells(
  markdown: string,
  q: string,
  patch: { status?: PracticeStatus; startDate?: string; startTime?: string; problem?: string }
): string | null {
  const nl = markdown.includes("\r\n") ? "\r\n" : "\n";
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const pt = tables(lines).find((t) => subjectCol(t) >= 0 && col(t, "level") >= 0 && col(t, "status") >= 0);
  if (!pt) return null;
  const cQ = col(pt, "#", "q");
  const row = pt.rows.find((r, i) => (cQ >= 0 ? cellText(r.cells[cQ] ?? "") : `Q${i + 1}`).toUpperCase() === q.toUpperCase());
  if (!row) return null;
  const cells = [...row.cells];
  const set = (name: string, value: string | undefined) => {
    if (value === undefined) return true;
    const c = col(pt, name);
    if (c < 0) return false;
    cells[c] = value === "" ? " " : ` ${value} `;
    return true;
  };
  if (!set("status", patch.status) || !set("start date", patch.startDate) || !set("start time", patch.startTime)) return null;
  if (patch.problem !== undefined) {
    const c = subjectCol(pt);
    if (c < 0) return null;
    cells[c] = ` ${patch.problem.replace(/\|/g, "\\|")} `;
  }
  lines[row.line] = "|" + cells.join("|") + "|";
  return lines.join(nl);
}
