// One finished interview as a locked Notebook folder: content/notes/interviews/interview-<NNN>/ (specs R9).
//   report.md          the summary, the scores, the delivery table, the emotion moments with their short quotes, the actions
//   round-<i>-<type>.md  one file per round that was played: the question, and what I made (the code, the design notes with
//                        their Mermaid diagram, the whiteboard as an Excalidraw drawing the Notebook shows)
// Everything of one interview sits in its own folder, so it is one place to open and one thing to delete.
// It never holds the full transcript or any recording: the notes sync commits `content/`, and speech stays in data/ (SC-006).
// Server-only (it writes files); the rendering itself is pure.

import fs from "node:fs";
import path from "node:path";
import { ROUND_LABEL, VERDICT_LABEL, type Loop, type Round } from "./interviewTypes";
import { SCENE_NOTE_MAX, roundWork, workSummary } from "./interviewWork";

const NOTES_DIR = path.join(process.cwd(), "content", "notes");
const FOLDER = "interviews";

/** Zero-padded, because the Notebook sorts folders by their name as text: interview-009 comes before interview-010. */
export const noteFolder = (n: number) => `interview-${String(n).padStart(3, "0")}`;
/** Where the note was written before each interview had a folder. Replaced by the folder when that is written. */
export const legacyNoteFile = (n: number) => `interview-${n}.md`;
export const roundNoteFile = (r: Pick<Round, "i" | "type">) => `round-${r.i + 1}-${r.type}.md`;
const ROUND_FILE = /^round-\d+-[a-z]+\.md$/;

/** The address of a note of this interview in the Notebook. */
const noteLink = (n: number, file: string) => `/notebook/${FOLDER}/${noteFolder(n)}/${file.replace(/\.md$/, "")}`;

/** A table cell: one line, with the pipe escaped so it cannot split the cell. */
const cell = (s: string | number) => String(s).replace(/\s+/g, " ").replace(/\|/g, "\\|").trim();
const row = (...cells: (string | number)[]) => `| ${cells.map(cell).join(" | ")} |`;

const dateOf = (iso: string | null | undefined) => (iso ?? "").slice(0, 10);
const lf = (s: string) => s.replace(/\r\n?/g, "\n");

function roundTitle(r: Round): string {
  const t = r.topic.title && r.topic.title.trim() ? `, ${r.topic.title.trim()}` : "";
  return `Round ${r.i + 1}: ${ROUND_LABEL[r.type]}${t}`;
}

function typesLabel(rounds: Round[]): string {
  const seen: string[] = [];
  for (const r of rounds) if (r.status !== "skipped" && !seen.includes(ROUND_LABEL[r.type])) seen.push(ROUND_LABEL[r.type]);
  return seen.join(" + ") || "Interview";
}

/** Rounds that were played: not skipped and not waiting. The closing talk has nothing to keep, so it has no file of its own. */
const playedRounds = (loop: Loop) => [...loop.rounds].filter((r) => r.status === "done" || r.status === "break" || r.status === "live").sort((a, b) => a.i - b.i);
const hasFile = (r: Round) => r.workspace.kind !== "none";

/** A fenced block that cannot be closed early by backticks inside it. */
function fence(body: string, lang = ""): string {
  const longest = Math.max(2, ...(body.match(/`+/g) ?? []).map((s) => s.length));
  const ticks = "`".repeat(longest + 1);
  return `${ticks}${lang}\n${body.replace(/\s+$/, "")}\n${ticks}`;
}

/** My own notes put under a section of the note: their headings step down so they never break the note's outline. Fences are left alone. */
function demote(md: string, by = 2): string {
  let inFence = false;
  return lf(md)
    .split("\n")
    .map((line) => {
      if (/^ {0,3}(`{3,}|~{3,})/.test(line)) inFence = !inFence;
      const h = !inFence && /^(#{1,6})(\s+\S.*)$/.exec(line);
      return h ? `${"#".repeat(Math.min(6, h[1].length + by))}${h[2]}` : line;
    })
    .join("\n")
    .trim();
}

/** The Markdown of report.md. Needs a loop that has a report. */
export function renderReportNote(loop: Loop): string {
  const report = loop.report;
  if (!report) throw new Error("The loop has no report yet.");
  const rounds = [...loop.rounds].filter((r) => r.status !== "skipped").sort((a, b) => a.i - b.i);
  const d = report.delivery;
  const out: string[] = [];

  out.push(`# Interview ${loop.n}: Report`, "");
  out.push(`**${dateOf(loop.finishedAt ?? report.generatedAt)}, ${typesLabel(rounds)}.** Overall ${report.overall} of 100, ${VERDICT_LABEL[report.verdict]}. Scored by ${report.model}; the delivery numbers are counted from the transcript, not judged.`, "");
  out.push(report.summary, "");

  const kept = playedRounds(loop).filter(hasFile);
  if (kept.length) {
    out.push("## Your work", "");
    for (const r of kept) out.push(`- [${roundTitle(r)}](${noteLink(loop.n, roundNoteFile(r))}): ${workSummary(roundWork(r))}.`);
    out.push("", "The full transcript and any recordings stay in the app, on the report page of this interview, not in the Notebook.", "");
  }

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

/** The Markdown of one round's file: the question, then what I made. Null for a round with no workspace (the closing talk). */
export function renderRoundNote(loop: Loop, r: Round): string | null {
  if (!hasFile(r)) return null;
  const w = roundWork(r);
  // The Notebook's sidebar is narrow, so a round's title starts with what tells it apart; the interview is the folder it sits in.
  const out: string[] = [`# ${roundTitle(r)}`, ""];

  const facts = [
    r.score ? `Scored ${r.score.overall} of 100, ${VERDICT_LABEL[r.score.verdict]}.` : "Not scored.",
    `${Math.max(1, Math.round(r.elapsedSec / 60))} of ${r.timeBoxMin} minutes.`,
    `${r.hintsUsed} ${r.hintsUsed === 1 ? "hint" : "hints"} asked.`,
  ];
  out.push(`${dateOf(r.endedAt ?? r.startedAt ?? loop.finishedAt ?? loop.createdAt)}. ${facts.join(" ")} Marks and feedback are in the [report](${noteLink(loop.n, "report.md")}).`, "");

  out.push("## Question", "");
  if (w.title) out.push(`${w.title}`, "");
  if (w.scenario) out.push(w.scenario, "");
  else if (r.type !== "dsa") out.push("The interviewer made this question up as they went, so it was spoken, not prepared. It is in the transcript on the report page.", "");

  if (r.type === "dsa") {
    out.push("## Your code", "");
    if (w.code.trim()) out.push(fence(lf(w.code), (w.language ?? "").replace(/[^\w+#.-]/g, "")), "");
    else out.push("Nothing was written in the editor.", "");
  } else if (r.type === "lld") {
    out.push("## Your design", "");
    if (w.notes.trim()) out.push(demote(w.notes), "");
    else out.push("Nothing was written in the sketch.", "");
  } else {
    out.push("## Your whiteboard", "");
    if (w.scene && w.scene.length <= SCENE_NOTE_MAX) out.push(fence(w.scene, "excalidraw"), "");
    else if (w.scene) out.push(`The board has ${w.shapes} shapes, too many to keep in a note. It is on the report page of this interview.`, "");
    else out.push("Nothing was drawn.", "");
    if (w.notes.trim()) out.push("## Your notes", "", demote(w.notes), "");
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n");
}

export type NoteFile = { file: string; content: string };
export type InterviewNotes = { folder: string; files: NoteFile[] };

/**
 * What would be written for this loop: report.md and one file per round that has a workspace. Null when the setting is
 * off (unless `force`: a person asked for it) or the report is not there yet.
 */
export function reportNote(loop: Loop, opts: { force?: boolean } = {}): InterviewNotes | null {
  if (!loop.report || (!opts.force && !loop.settings.saveToNotebook)) return null;
  const files: NoteFile[] = [{ file: "report.md", content: renderReportNote(loop) }];
  for (const r of playedRounds(loop)) {
    const content = renderRoundNote(loop, r);
    if (content) files.push({ file: roundNoteFile(r), content });
  }
  return { folder: noteFolder(loop.n), files };
}

/** One file in one step: a temporary file, then a rename. */
function writeFileAtomic(target: string, content: string) {
  const tmp = `${target}.${process.pid}.tmp`;
  try {
    fs.writeFileSync(tmp, content, "utf8");
    fs.renameSync(tmp, target);
  } catch (e) {
    fs.rmSync(tmp, { force: true });
    throw e;
  }
}

/**
 * Writes the folder of this interview (each file in one step) and returns its path, or null when nothing is written. Round
 * files of an earlier write that are no longer wanted go; so does the single file of the older layout, once the folder is in.
 */
export function writeReportNote(loop: Loop, notesRoot = NOTES_DIR, opts: { force?: boolean } = {}): string | null {
  const note = reportNote(loop, opts);
  if (!note) return null;
  const dir = path.join(notesRoot, FOLDER, note.folder);
  fs.mkdirSync(dir, { recursive: true });
  for (const f of note.files) writeFileAtomic(path.join(dir, f.file), f.content);
  const wanted = new Set(note.files.map((f) => f.file));
  for (const name of fs.readdirSync(dir)) if (ROUND_FILE.test(name) && !wanted.has(name)) fs.rmSync(path.join(dir, name), { force: true });
  fs.rmSync(path.join(notesRoot, FOLDER, legacyNoteFile(loop.n)), { force: true });
  return dir;
}

/** Removes everything of a deleted interview in the Notebook: its folder, and the single file of the older layout. True when there was something. */
export function deleteReportNote(n: number, notesRoot = NOTES_DIR): boolean {
  const folder = path.join(notesRoot, FOLDER, noteFolder(n));
  const legacy = path.join(notesRoot, FOLDER, legacyNoteFile(n));
  const found = fs.existsSync(folder) || fs.existsSync(legacy);
  fs.rmSync(folder, { recursive: true, force: true });
  fs.rmSync(legacy, { force: true });
  return found;
}
