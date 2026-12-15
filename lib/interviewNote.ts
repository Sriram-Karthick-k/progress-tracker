// The finished report as a locked Notebook note: content/notes/interviews/interview-<n>.md (specs R9). It holds the
// summary, the scores, the delivery table, the emotion moments with their short quotes and the three actions. It never
// holds the full transcript or any recording: the notes sync commits `content/`, and speech stays in data/ (SC-006).
// Server-only (it writes a file); the rendering itself is pure.

import fs from "node:fs";
import path from "node:path";
import { ROUND_LABEL, VERDICT_LABEL, type Loop, type Round } from "./interviewTypes";

const NOTES_DIR = path.join(process.cwd(), "content", "notes");
const FOLDER = "interviews";

export const noteFile = (n: number) => `interview-${n}.md`;

/** A table cell: one line, with the pipe escaped so it cannot split the cell. */
const cell = (s: string | number) => String(s).replace(/\s+/g, " ").replace(/\|/g, "\\|").trim();
const row = (...cells: (string | number)[]) => `| ${cells.map(cell).join(" | ")} |`;

const dateOf = (iso: string | null | undefined) => (iso ?? "").slice(0, 10);

function roundTitle(r: Round): string {
  const t = r.topic.title && r.topic.title.trim() ? `, ${r.topic.title.trim()}` : "";
  return `Round ${r.i + 1}: ${ROUND_LABEL[r.type]}${t}`;
}

function typesLabel(rounds: Round[]): string {
  const seen: string[] = [];
  for (const r of rounds) if (r.status !== "skipped" && !seen.includes(ROUND_LABEL[r.type])) seen.push(ROUND_LABEL[r.type]);
  return seen.join(" + ") || "Interview";
}

/** The Markdown of the note. Needs a loop that has a report. */
export function renderReportNote(loop: Loop): string {
  const report = loop.report;
  if (!report) throw new Error("The loop has no report yet.");
  const rounds = [...loop.rounds].filter((r) => r.status !== "skipped").sort((a, b) => a.i - b.i);
  const d = report.delivery;
  const out: string[] = [];

  out.push(`# ${loop.n}. Interview ${loop.n}: ${typesLabel(rounds)}, ${VERDICT_LABEL[report.verdict]} (${report.overall})`, "");
  out.push(`**${dateOf(loop.finishedAt ?? report.generatedAt)}.** Overall ${report.overall} of 100, ${VERDICT_LABEL[report.verdict]}. Scored by ${report.model}; the delivery numbers are counted from the transcript, not judged.`, "");
  out.push(report.summary, "");

  out.push("## Rounds", "");
  out.push(row("Round", "Topic", "Score", "Verdict", "Time", "Hints"), row("---", "---", "---", "---", "---", "---"));
  for (const r of rounds) {
    out.push(row(`${r.i + 1}. ${ROUND_LABEL[r.type]}`, r.topic.title ?? "", r.score ? r.score.overall : "not scored", r.score ? VERDICT_LABEL[r.score.verdict] : "", `${Math.max(1, Math.round(r.elapsedSec / 60))} min`, r.hintsUsed));
  }
  out.push("");

  out.push("## Delivery", "");
  out.push(row("Measure", "Value", "In plain words"), row("---", "---", "---"));
  if (d.wpmMedian > 0) out.push(row("Pace", `${d.wpmMedian} words a minute`, "The healthy band is 120 to 160."));
  else out.push(row("Pace", "not measured", "Only spoken turns have word timings."));
  out.push(row("Fillers per 100 words (approximate)", d.fillerPer100, "The speech engine drops some fillers, so the true number is a little higher."));
  out.push(row("Hedges per 100 words", d.hedgePer100, "\"I think\", \"maybe\", \"sort of\"."));
  out.push(row("Long pauses", d.longPauseCount, "Six seconds or more without saying you were thinking."));
  out.push(row("Time to start answering", `${(d.medianResponseLatencyMs / 1000).toFixed(1)} s`, "Median, from the end of the question to your first word."));
  out.push(row("Talk ratio", `${Math.round(d.talkRatio * 100)}%`, "Your speaking time over everyone's."));
  out.push("");
  for (const note of d.notes) out.push(`- ${note}`);
  if (d.notes.length) out.push("");

  const scored = rounds.filter((r) => r.score);
  if (scored.length) {
    out.push("## Scores", "");
    for (const r of scored) {
      const s = r.score!;
      out.push(`### ${roundTitle(r)}`, "");
      out.push(row("Dimension", "Score (1 to 5)", "Comment"), row("---", "---", "---"));
      for (const dim of s.dimensions) out.push(row(dim.label, dim.score, dim.comment));
      out.push("");
      if (s.strengths.length) out.push("Strengths: " + s.strengths.map((x) => x.trim()).join("; ") + ".", "");
      if (s.improvements.length) out.push("To work on: " + s.improvements.map((x) => x.trim()).join("; ") + ".", "");
    }
  }

  const moments = report.emotion.moments;
  out.push("## How it came across", "");
  const dist = Object.entries(report.emotion.distribution).sort((a, b) => b[1] - a[1]);
  if (dist.length) out.push("Turn by turn, the estimate was: " + dist.map(([label, count]) => `${label} ${count}`).join(", ") + ". These are estimates from your words, with their timing, and can be wrong.", "");
  for (const note of report.emotion.notes) out.push(note, "");
  for (const m of moments) {
    out.push(`- Round ${m.round + 1}, turn ${m.k} (${m.label}): "${m.quote}". ${m.context ? m.context.replace(/\.$/, "") + ". " : ""}${m.tip ? `Tip: ${m.tip}` : ""}`.trim());
  }
  if (moments.length) out.push("");

  out.push("## Next", "");
  report.actions.forEach((a, i) => out.push(`${i + 1}. ${a}`));
  out.push("");
  return out.join("\n");
}

/** What would be written for this loop, or null when the setting is off or the report is not there yet. */
export function reportNote(loop: Loop): { file: string; content: string } | null {
  if (!loop.settings.saveToNotebook || !loop.report) return null;
  return { file: noteFile(loop.n), content: renderReportNote(loop) };
}

/** Writes the note in one step (a temporary file, then a rename). Returns its path, or null when nothing is written. */
export function writeReportNote(loop: Loop, notesRoot = NOTES_DIR): string | null {
  const note = reportNote(loop);
  if (!note) return null;
  const dir = path.join(notesRoot, FOLDER);
  fs.mkdirSync(dir, { recursive: true });
  const target = path.join(dir, note.file);
  const tmp = `${target}.${process.pid}.tmp`;
  try {
    fs.writeFileSync(tmp, note.content, "utf8");
    fs.renameSync(tmp, target);
  } catch (e) {
    fs.rmSync(tmp, { force: true });
    throw e;
  }
  return target;
}

/** Removes the note of a deleted interview. True when there was one. */
export function deleteReportNote(n: number, notesRoot = NOTES_DIR): boolean {
  const target = path.join(notesRoot, FOLDER, noteFile(n));
  if (!fs.existsSync(target)) return false;
  fs.rmSync(target, { force: true });
  return true;
}
