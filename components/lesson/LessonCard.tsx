import Link from "next/link";
import { AlertTriangle, Folder } from "lucide-react";
import { DeleteButton } from "@/components/lesson/DeleteButton";
import { folderHref } from "@/components/lesson/LessonCrumbs";
import { LessonThumb } from "@/components/lesson/LessonThumb";
import { Card } from "@/components/ui";
import { lessonMinutes, type FolderCard, type LessonEntry } from "@/lib/lessons";

// The whole card is one click target: the title is a link stretched over the card (after:absolute after:inset-0), so the
// delete button can sit in the card as a real button of its own, above the stretched link, and never inside the link.
const STRETCH = "outline-none after:absolute after:inset-0 after:content-[''] focus-visible:after:rounded-2xl focus-visible:after:ring-2 focus-visible:after:ring-indigo-400";

/** A video: its own picture on top, the title and what it teaches, and a footer with a few tags and the delete button. */
export function LessonCard({ entry, editable = false }: { entry: LessonEntry; editable?: boolean }) {
  const { slug, lesson, errors } = entry;
  if (!lesson) {
    return (
      <Card className="min-w-0 border-rose-400/30 p-4">
        <div className="flex items-start gap-3">
          <AlertTriangle size={18} className="mt-0.5 shrink-0 text-rose-300" aria-hidden />
          <div className="min-w-0 flex-1">
            <h2 className="break-all text-[15px] font-semibold text-white">{slug}.json has problems</h2>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-[13px] text-slate-400">
              {errors.slice(0, 6).map((e, i) => (
                <li key={i}>{e}</li>
              ))}
            </ul>
          </div>
          {editable && <DeleteButton variant="quiet" target={{ kind: "lesson", slug, title: slug }} />}
        </div>
      </Card>
    );
  }
  const chips = lesson.chips ?? [];
  return (
    <Card lift className="group relative flex h-full min-w-0 flex-col overflow-hidden transition-colors hover:border-white/25" >
      <div data-testid="lesson-card" className="flex flex-1 flex-col">
        <LessonThumb lesson={lesson} minutes={lessonMinutes(lesson)} />
        <div className="flex-1 p-4 pb-3">
          <h2 className="text-[15px] font-semibold leading-snug text-white">
            <Link href={`/lessons/${slug}`} className={`line-clamp-2 ${STRETCH}`}>
              {lesson.title}
            </Link>
          </h2>
          <p className="mt-1.5 line-clamp-2 text-[13px] leading-relaxed text-slate-400">{lesson.summary}</p>
        </div>
      </div>
      <div className="flex min-h-[52px] items-center justify-between gap-2 border-t border-white/[0.07] py-2 pl-4 pr-2">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          {chips.slice(0, 3).map((c) => (
            <span key={c} className="rounded-full bg-white/[0.06] px-2 py-0.5 text-[11px] font-medium text-slate-300">
              {c}
            </span>
          ))}
          {chips.length > 3 && <span className="text-[11px] text-slate-500">+{chips.length - 3}</span>}
        </div>
        {editable && <DeleteButton variant="quiet" target={{ kind: "lesson", slug, title: lesson.title }} />}
      </div>
    </Card>
  );
}

// Each folder gets one colour for its icon, picked from its name, so DSA, LLD and HLD are told apart at a glance.
const TINTS = ["bg-amber-500/15 text-amber-300", "bg-sky-500/15 text-sky-300", "bg-emerald-500/15 text-emerald-300", "bg-violet-500/15 text-violet-300", "bg-rose-500/15 text-rose-300", "bg-indigo-500/15 text-indigo-300"] as const;
export const tintOf = (name: string) => TINTS[[...name.toLowerCase()].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 9973, 7) % TINTS.length];

const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** A folder as one tidy row: a coloured folder icon, its name, how much is in it, and the delete button. */
export function FolderTile({ folder, editable = false }: { folder: FolderCard; editable?: boolean }) {
  return (
    <div data-testid="folder-tile" className="group relative flex items-center rounded-2xl border border-white/10 bg-white/[0.03] transition hover:border-white/25 hover:bg-white/[0.06]">
      <Link href={folderHref(folder.path)} className={`flex min-w-0 flex-1 items-center gap-3.5 rounded-2xl p-3.5 ${STRETCH}`}>
        <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl ${tintOf(folder.name)}`}>
          <Folder size={20} fill="currentColor" fillOpacity={0.22} aria-hidden />
        </span>
        <span className="min-w-0">
          <span className="block truncate text-[15px] font-semibold text-white">{folder.name}</span>
          <span className="block truncate text-xs text-slate-500">
            {count(folder.lessons, "video")}
            {folder.folders > 0 && ` · ${count(folder.folders, "folder")}`}
          </span>
        </span>
      </Link>
      {editable && <DeleteButton variant="quiet" className="mr-2" target={{ kind: "folder", path: folder.path, name: folder.name, lessons: folder.lessons, folders: folder.folders }} />}
    </div>
  );
}
