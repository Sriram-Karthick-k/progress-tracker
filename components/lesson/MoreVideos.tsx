import Link from "next/link";
import { LessonThumb } from "@/components/lesson/LessonThumb";
import { Card } from "@/components/ui";
import { lessonMinutes, type LessonEntry } from "@/lib/lesson/lessons";

// The rail beside a lesson: a few other videos picked at random, so the space next to the video and the notes is a way on to the
// next thing to watch. Each row is one click target: the title is a link stretched over the row.

export function MoreVideos({ entries }: { entries: LessonEntry[] }) {
  const shown = entries.filter((e) => e.lesson);
  if (!shown.length) return null;
  return (
    <Card id="more-videos" className="p-3.5">
      <h2 className="px-1.5 pb-2.5 pt-1 text-sm font-semibold tracking-tight text-white">More videos</h2>
      <ul className="space-y-1.5">
        {shown.map(({ slug, folder, lesson }) => (
          <li key={slug} className="group relative flex items-start gap-3 rounded-xl p-1.5 transition-colors hover:bg-white/[0.05]">
            <div className="w-36 shrink-0 overflow-hidden rounded-lg border border-white/10">
              <LessonThumb lesson={lesson!} minutes={lessonMinutes(lesson!)} />
            </div>
            <div className="min-w-0 flex-1 py-0.5">
              <Link
                href={`/lessons/${slug}`}
                className="line-clamp-3 text-sm font-semibold leading-snug text-white outline-none after:absolute after:inset-0 after:rounded-xl after:content-[''] focus-visible:after:ring-2 focus-visible:after:ring-indigo-400"
              >
                {lesson!.title}
              </Link>
              <p className="mt-1 truncate text-2xs text-slate-500">
                {folder || "Videos"} · {lesson!.steps.length} steps
              </p>
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}
