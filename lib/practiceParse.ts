// Parses a MySQL practice session note (content/notes/practice/mysql/session-<N>.md). Pure: no imports, so the
// app (lib/practice.ts) and the helper script (scripts/practice-tools.mjs) share exactly one parser. It repeats
// a few small table helpers from lib/contestParse.ts on purpose: Node's own TypeScript support can only load
// files that import nothing.
//
// What a session note must look like is written down in content/notes/practice/overview.md. In short:
//
//   # <N>. MySQL session <N>: <description>
//   | # | Task | Level | Points | Start date | Start time | Status |      one row per task: Q1, Q2, ...
//   **Session day: YYYY-MM-DD.** Time box: 1 hour 30 minutes in total, 26 points.
//
//   ## Q1. <title> (Easy, 3 points)
//   <the task, in markdown>
//   Order: any            (or "Order: matters" when the rows must come back in a given order)
//   ```sql schema         the tables and sample rows (loaded into a throwaway database)
//   <!-- solution         the reference query; the expected output is whatever it returns
//   SELECT ...
//   -->

export const SQL_STATUSES = ["Not started", "In progress", "Solved", "Failed", "Skipped"] as const;
export type SqlStatus = (typeof SQL_STATUSES)[number];
export type SqlLevel = "Easy" | "Medium" | "Hard";

export type SqlTask = {
  q: string; // "Q1"
  title: string;
  level: SqlLevel | "";
  points: number;
  startDate: string;
  startTime: string;
  status: SqlStatus;
  statement: string; // markdown, without the schema and the solution
  schema: string; // SQL that creates and fills the tables
  solution: string; // the reference query
  orderMatters: boolean;
};

export type SqlSession = {
  n: number;
  title: string;
  file: string; // "session-1.md"
  day: string | null;
  timeBoxMinutes: number | null;
  totalPoints: number;
  tasks: SqlTask[];
};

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

export function normSqlStatus(s: string): SqlStatus {
  const x = s.trim().toLowerCase();
  if (/^(solved|done|accepted|ac)$/.test(x)) return "Solved";
  if (/^(in progress|started|working)$/.test(x)) return "In progress";
  if (/^failed?$/.test(x)) return "Failed";
  if (/^skipped?$/.test(x)) return "Skipped";
  return "Not started";
}

const normLevel = (s: string): SqlLevel | "" => {
  const x = s.trim().toLowerCase();
  return x === "easy" ? "Easy" : x === "medium" ? "Medium" : x === "hard" ? "Hard" : "";
};

function minutesOf(text: string): number | null {
  const m = text.match(/time box:\s*(?:(\d+)\s*hours?)?\s*(?:(?:and\s*)?(\d+)\s*minutes?)?/i);
  if (!m || (!m[1] && !m[2])) return null;
  return Number(m[1] || 0) * 60 + Number(m[2] || 0);
}

/** One "## Q<k>. ..." section: its statement, schema, solution and ordering rule. */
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

  const orderMatters = /^\s*order:\s*matters\b/im.test(rest);
  const statement = rest
    .replace(/^\s*order:.*$/gim, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return { statement, schema, solution, orderMatters };
}

/** The session in `markdown`, or null if this note is not a MySQL session (no "MySQL session N" title or no task table). */
export function parseSqlSession(file: string, markdown: string): SqlSession | null {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const h1 = lines.find((l) => /^#\s+/.test(l));
  const tm = h1?.match(/^#\s+(?:\d+\.\s*)?MySQL\s+session\s+(\d+)\s*(?:[:\-–—]\s*(.*))?$/i);
  if (!tm) return null;
  const pt = tables(lines).find((t) => col(t, "task") >= 0 && col(t, "level") >= 0);
  if (!pt) return null;

  const cTask = col(pt, "task");
  const cQ = col(pt, "#", "q");
  const cLevel = col(pt, "level");
  const cPoints = col(pt, "points");
  const cDate = col(pt, "start date");
  const cTime = col(pt, "start time");
  const cStatus = col(pt, "status");

  // sections by their "## Q<k>" heading (a code fence may contain "##", so skip fenced lines)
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

  const tasks: SqlTask[] = pt.rows.map((r, i) => {
    const q = (cQ >= 0 ? cellText(r.cells[cQ] ?? "") : "") || `Q${i + 1}`;
    return {
      q,
      title: cellText(r.cells[cTask] ?? ""),
      level: normLevel(cellText(r.cells[cLevel] ?? "")),
      points: cPoints >= 0 ? Number.parseInt(cellText(r.cells[cPoints] ?? ""), 10) || 0 : 0,
      startDate: cDate >= 0 ? cellText(r.cells[cDate] ?? "") : "",
      startTime: cTime >= 0 ? cellText(r.cells[cTime] ?? "") : "",
      status: cStatus >= 0 ? normSqlStatus(cellText(r.cells[cStatus] ?? "")) : "Not started",
      ...parseSection(sections.get(q.toUpperCase()) ?? ""),
    };
  });
  if (!tasks.length) return null;

  const day = markdown.match(/session day:?\s*\**\s*(\d{4}-\d{2}-\d{2})/i)?.[1] ?? null;
  return {
    n: Number(tm[1]),
    title: (tm[2] ?? "").trim().replace(/\.$/, "") || `MySQL session ${tm[1]}`,
    file,
    day,
    timeBoxMinutes: minutesOf(markdown),
    totalPoints: tasks.reduce((s, t) => s + t.points, 0),
    tasks,
  };
}

/** Rewrites the Status / Start date / Start time cells of one task row; returns the new markdown, or null if the row or column is missing. */
export function setTaskCells(
  markdown: string,
  q: string,
  patch: { status?: SqlStatus; startDate?: string; startTime?: string }
): string | null {
  const nl = markdown.includes("\r\n") ? "\r\n" : "\n";
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const pt = tables(lines).find((t) => col(t, "task") >= 0 && col(t, "level") >= 0 && col(t, "status") >= 0);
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
  lines[row.line] = "|" + cells.join("|") + "|";
  return lines.join(nl);
}
