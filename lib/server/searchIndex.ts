// Server-only: the part of the global search (the command palette) that lives on disk and changes while the app runs:
// videos and their folders, interview loops, practice sessions, English conversations and weekly plans. The palette adds
// it to what is fixed at build time (pages, roadmaps, resources, problems) and to the notes (/api/notes/search).
//
// What is NOT put in: the problems of a DSA practice session that is not completed (they are blind: the user must not see
// what they are before they open them), the hidden title of a blind interview round, a MySQL task's schema or reference
// query, an LLD or HLD rubric, what was said in an interview or an English conversation, and every word of the transcripts.

import { englishStore } from "../english/englishStore";
import { summarize, store as interviewStore } from "../interview/interview";
import { listWeeks, readPlan } from "../plan/plan";
import { weekLabel } from "../plan/planParse";
import { blindProblems, getSessions } from "../practice/practice";
import { folderLabel } from "../lesson/lessonPath";
import { lessonMinutes, readTree } from "../lesson/lessons";

export type WorkspaceHit = { group: string; title: string; sub: string; href: string; body?: string };
export type WorkspaceIndex = { hits: WorkspaceHit[]; blind: number[] };

const low = (...parts: (string | undefined | null | false)[]) => parts.filter(Boolean).join(" ").toLowerCase();
const day = (iso: string | null | undefined) => (iso ? iso.slice(0, 10) : "");
const count = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
const ROUND = { dsa: "DSA", design: "design", behavioral: "behavioral", mysql: "MySQL", lld: "LLD", hld: "HLD" } as Record<string, string>;

/** Runs one source; a source that fails (a missing folder, a half-written file) leaves its own hits out and nothing else. */
function part(into: WorkspaceHit[], make: () => WorkspaceHit[]) {
  try {
    into.push(...make());
  } catch {
    /* that source is skipped */
  }
}

function videos(): WorkspaceHit[] {
  const tree = readTree();
  const out: WorkspaceHit[] = [];
  for (const l of tree.lessons) {
    if (!l.lesson) continue;
    out.push({
      group: "Videos",
      title: l.lesson.title,
      sub: `${l.folder ? l.folder.replace(/\//g, " / ") : "Video lessons"} ·${lessonMinutes(l.lesson)} min`,
      href: `/lessons/${l.slug}`,
      body: low(l.lesson.summary, ...(l.lesson.chips ?? []), ...(l.lesson.recap ?? [])),
    });
  }
  for (const f of tree.folders) {
    const inside = tree.lessons.filter((l) => l.folder === f || l.folder.startsWith(`${f}/`)).length;
    out.push({ group: "Videos", title: folderLabel(f), sub: `video folder · ${count(inside, "video")}`, href: `/lessons?folder=${encodeURIComponent(f)}` });
  }
  out.push(
    { group: "Videos", title: "Generate a video with Claude", sub: "describe a topic, Claude makes the lesson", href: "/lessons?new=video", body: "generate video, make a video, new video, create a video, ai lesson, claude" },
    { group: "Videos", title: "New video folder", sub: "organise your videos", href: "/lessons?new=folder", body: "new folder, create a folder, make a folder, organise videos" },
  );
  return out;
}

function interviews(): WorkspaceHit[] {
  const out: WorkspaceHit[] = [{ group: "Interview", title: "New interview", sub: "start a voice interview", href: "/interview/new", body: "create start mock voice round loop" }];
  for (const loop of interviewStore.listLoops()) {
    const s = summarize(loop); // blind rounds keep their title hidden here
    const rounds = s.rounds.map((r) => ROUND[r.type] ?? r.type);
    out.push({
      group: "Interview",
      title: `Interview ${s.n}${s.company ? ` · ${s.company}` : ""}`,
      sub: [s.status, day(s.createdAt), s.overall !== null ? `score ${Math.round(s.overall)}` : ""].filter(Boolean).join(" · "),
      href: `/interview/${s.n}`,
      body: low(s.company, s.preset, s.verdict, ...rounds, ...s.rounds.map((r) => r.title)),
    });
  }
  return out;
}

function practice(): WorkspaceHit[] {
  const out: WorkspaceHit[] = [{ group: "Practice", title: "English practice", sub: "talk with Sam", href: "/practice/english", body: "english fluency speaking conversation vocabulary words" }];
  for (const s of getSessions()) {
    const solved = s.items.filter((i) => i.status === "Solved").length;
    const open = s.kind !== "dsa" || !!s.completedOn; // a DSA session is blind until it is completed
    out.push({
      group: "Practice",
      title: `Practice ${s.n} · ${s.kind === "dsa" ? "DSA" : s.kind === "mysql" ? "MySQL" : s.kind.toUpperCase()}`,
      sub: `${count(s.items.length, s.kind === "dsa" ? "problem" : "task")} · ${solved} solved${s.completedOn ? " · completed" : ""}`,
      href: `/practice/${s.n}`,
      body: open ? low(s.title, ...s.items.map((i) => i.title)) : low("dsa", `practice ${s.n}`),
    });
  }
  for (const e of englishStore.list()) {
    out.push({ group: "Practice", title: `English · ${e.topic ?? "free talk"}`, sub: `conversation · ${day(e.createdAt)}`, href: `/practice/english/${e.id}`, body: low(e.topic) });
  }
  return out;
}

function plans(): WorkspaceHit[] {
  const out: WorkspaceHit[] = [];
  for (const week of listWeeks().reverse()) {
    const p = readPlan(week);
    if (!p) continue;
    const tasks = p.days.flatMap((d) => d.tasks);
    out.push({
      group: "Weekly Plan",
      title: `Plan · ${weekLabel(week)}`,
      sub: `${count(tasks.length, "task")} · ${tasks.filter((t) => t.done).length} done`,
      href: `/plan?week=${week}`,
      body: low(p.summary, ...p.days.map((d) => d.focus), ...tasks.map((t) => t.title)),
    });
  }
  return out;
}

export function buildWorkspaceIndex(): WorkspaceIndex {
  const hits: WorkspaceHit[] = [];
  part(hits, videos);
  part(hits, interviews);
  part(hits, practice);
  part(hits, plans);
  let blind: number[] = [];
  try {
    blind = blindProblems(getSessions());
  } catch {
    /* none known */
  }
  return { hits, blind };
}
