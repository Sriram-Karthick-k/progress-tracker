// Parses a contest note (content/notes/contest/contest-<N>.md). Pure: no imports, so the app
// (lib/contests.ts) and the helper script (scripts/contest-tools.mjs) share exactly one parser.
//
// What a contest note must look like is written down in content/notes/contest/overview.md.
// In short: a title "# <N>. Contest <N>: <description>", one table with the columns
// # | Problem | Level | Points | Start date | Start time | Status, and optional "Contest day:" and
// "Time box:" facts. A contest is blind, so the note never says what kind of problem each one is:
// no pattern, no key idea, no statement.

export const CONTEST_STATUSES = ["Not started", "In progress", "Solved", "Failed", "Skipped"] as const;
export type ContestStatus = (typeof CONTEST_STATUSES)[number];
export type Level = "Easy" | "Medium" | "Hard";

export type ContestProblem = {
  q: string; // "Q1"
  number: number | null; // LeetCode number
  title: string;
  url: string;
  slug: string; // LeetCode URL slug
  level: Level | "";
  points: number;
  startDate: string;
  startTime: string;
  status: ContestStatus;
};

export type Contest = {
  n: number;
  title: string;
  file: string; // "contest-2.md"
  day: string | null; // "2026-11-27"
  timeBoxMinutes: number | null;
  totalPoints: number;
  problems: ContestProblem[];
};

// the same slug rule as the Notebook's headings (lib/notes.ts), so #anchors line up
export const slugify = (text: string) =>
  text.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") || "section";

/** Splits a table row into raw cells (keeping their spacing), honouring \| inside a cell. */
export function rawCells(line: string): string[] {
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

type Table = { header: string[]; headerLine: number; rows: { line: number; cells: string[] }[] };

function tables(lines: string[]): Table[] {
  const out: Table[] = [];
  let inFence = false;
  for (let i = 0; i < lines.length; i++) {
    if (/^\s*(`{3,}|~{3,})/.test(lines[i])) inFence = !inFence;
    if (inFence || !isRow(lines[i]) || !isSep(lines[i + 1] ?? "")) continue;
    const t: Table = { header: rawCells(lines[i]).map((c) => cellText(c).toLowerCase()), headerLine: i, rows: [] };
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

export function normStatus(s: string): ContestStatus {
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

function minutesOf(text: string): number | null {
  const m = text.match(/time box:\s*(?:(\d+)\s*hours?)?\s*(?:(?:and\s*)?(\d+)\s*minutes?)?/i);
  if (!m || (!m[1] && !m[2])) return null;
  return (Number(m[1] || 0) * 60) + Number(m[2] || 0);
}

/** The contest in `markdown`, or null if this note is not a contest (no "Contest N" title or no problem table). */
export function parseContest(file: string, markdown: string): Contest | null {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const h1 = lines.find((l) => /^#\s+/.test(l));
  const tm = h1?.match(/^#\s+(?:\d+\.\s*)?Contest\s+(\d+)\s*(?:[:\-–—]\s*(.*))?$/i);
  if (!tm) return null;
  const all = tables(lines);
  const pt = all.find((t) => col(t, "problem") >= 0 && col(t, "level") >= 0);
  if (!pt) return null;

  const cProblem = col(pt, "problem");
  const cQ = col(pt, "#", "q");
  const cLevel = col(pt, "level");
  const cPoints = col(pt, "points");
  const cDate = col(pt, "start date");
  const cTime = col(pt, "start time");
  const cStatus = col(pt, "status");

  const problems: ContestProblem[] = pt.rows.map((r, i) => {
    const pc = cellText(r.cells[cProblem] ?? "");
    const link = pc.match(/\[([^\]]*)\]\(([^)]*)\)/);
    const label = (link ? link[1] : pc).trim();
    const nm = label.match(/^(\d+)\.?\s+(.*)$/);
    const url = link ? link[2].trim() : "";
    const q = (cQ >= 0 ? cellText(r.cells[cQ] ?? "") : "") || `Q${i + 1}`;
    return {
      q,
      number: nm ? Number(nm[1]) : null,
      title: nm ? nm[2] : label,
      url,
      slug: url.split("/problems/")[1]?.split("/")[0] ?? "",
      level: normLevel(cellText(r.cells[cLevel] ?? "")),
      points: cPoints >= 0 ? Number.parseInt(cellText(r.cells[cPoints] ?? ""), 10) || 0 : 0,
      startDate: cDate >= 0 ? cellText(r.cells[cDate] ?? "") : "",
      startTime: cTime >= 0 ? cellText(r.cells[cTime] ?? "") : "",
      status: cStatus >= 0 ? normStatus(cellText(r.cells[cStatus] ?? "")) : "Not started",
    };
  });
  if (!problems.length) return null;

  const day = markdown.match(/contest day:?\s*\**\s*(\d{4}-\d{2}-\d{2})/i)?.[1] ?? null;
  return {
    n: Number(tm[1]),
    title: (tm[2] ?? "").trim().replace(/\.$/, "") || `Contest ${tm[1]}`,
    file,
    day,
    timeBoxMinutes: minutesOf(markdown),
    totalPoints: problems.reduce((s, p) => s + p.points, 0),
    problems,
  };
}

/** Rewrites the Status / Start date / Start time cells of one problem row; returns the new markdown, or null if the row or column is missing. */
export function setProblemCells(
  markdown: string,
  q: string,
  patch: { status?: ContestStatus; startDate?: string; startTime?: string }
): string | null {
  const nl = markdown.includes("\r\n") ? "\r\n" : "\n";
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const pt = tables(lines).find((t) => col(t, "problem") >= 0 && col(t, "level") >= 0 && col(t, "status") >= 0);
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
