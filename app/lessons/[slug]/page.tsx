import { notFound } from "next/navigation";
import { AlertTriangle } from "lucide-react";
import { Card, PAGE } from "@/components/ui";
import { DeleteButton } from "@/components/lesson/DeleteButton";
import { LessonBack, folderHref } from "@/components/lesson/LessonCrumbs";
import { LessonNotes } from "@/components/lesson/LessonNotes";
import { MoreVideos } from "@/components/lesson/MoreVideos";
import { LessonView } from "@/components/lesson/LessonView";
import { readNotes } from "@/lib/lesson/lessonNotes";
import { getLesson, randomLessons } from "@/lib/lesson/lessons";
import { renderMarkdown } from "@/lib/notes/notes";
import type { Metadata } from "next";

export function generateMetadata({ params }: { params: { slug: string } }): Metadata {
  return { title: getLesson(params.slug)?.lesson?.title ?? "Video lesson" };
}

export const dynamic = "force-dynamic";
const EDITABLE = process.env.NEXT_PUBLIC_NOTES_READONLY !== "1";

export default async function LessonPage({ params }: { params: { slug: string } }) {
  const entry = getLesson(params.slug);
  if (!entry) notFound();
  const { lesson, errors } = entry;
  // the notes: a README under the video, drawn like a Notebook note. A video without notes shows the summary points it always had.
  const notes = lesson ? readNotes(params.slug) : null;
  const notesHtml = notes ? (await renderMarkdown(notes)).html : null;
  const more = lesson ? randomLessons(params.slug, 4) : []; // beside the video: other videos to watch next
  const rail = (!!lesson?.recap && !notesHtml) || more.length > 0;

  return (
    <div className={PAGE}>
      <LessonBack to={entry.folder} />
      {lesson ? (
        <div>
          <div className="mb-5">
            <div className="flex items-start justify-between gap-3">
              <h1 className="min-w-0 text-2xl font-bold tracking-tight text-white">{lesson.title}</h1>
              {EDITABLE && <DeleteButton variant="text" target={{ kind: "lesson", slug: params.slug, title: lesson.title }} leaveTo={folderHref(entry.folder)} className="shrink-0" />}
            </div>
            <p className="mt-1 text-sm text-slate-400">{lesson.summary}</p>
            {lesson.chips && (
              <div className="mt-3 flex flex-wrap gap-2">
                {lesson.chips.map((c) => (
                  <span key={c} className="rounded-full border border-white/10 bg-white/[0.03] px-2.5 py-1 text-xs font-medium text-slate-300">
                    {c}
                  </span>
                ))}
              </div>
            )}
          </div>
          {/* wide screens: the video with its notes under it, and beside them the summary points (a video without notes) and other
              videos to watch; the video is never taller than the screen, so its controls stay in view. Narrower, the rail comes last. */}
          <div className={rail ? "2xl:grid 2xl:grid-cols-[minmax(0,1fr)_22rem] 2xl:items-start 2xl:gap-6" : undefined}>
            <div className="min-w-0">
              <div style={{ maxWidth: "calc((100dvh - 14rem) * 16 / 9)", minWidth: "min(100%, 20rem)" }}>
                <LessonView slug={params.slug} lesson={lesson} />
              </div>
              <LessonNotes slug={params.slug} html={notesHtml} editable={EDITABLE} />
            </div>
            {rail && (
              <aside aria-label="More to watch" className="mt-10 space-y-5 2xl:sticky 2xl:top-[calc(1.5rem+var(--nav-top,0px))] 2xl:mt-0">
                {lesson.recap && !notesHtml && (
                  <Card className="p-5">
                    <h2 className="text-base font-semibold tracking-tight text-white">Summary</h2>
                    <ul className="mt-3 space-y-2.5 text-sm leading-relaxed text-slate-200">
                      {lesson.recap.map((point, i) => (
                        <li key={i} className="flex gap-3">
                          <span className="mt-[9px] h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-400" aria-hidden />
                          <span className="min-w-0">{point}</span>
                        </li>
                      ))}
                    </ul>
                  </Card>
                )}
                <MoreVideos entries={more} />
              </aside>
            )}
          </div>
        </div>
      ) : (
        <Card className="border-rose-400/30 p-5">
          <div className="flex items-start gap-3">
            <AlertTriangle size={18} className="mt-0.5 shrink-0 text-rose-300" aria-hidden />
            <div className="min-w-0">
              <h1 className="font-bold text-white">This lesson has problems</h1>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-400">
                {errors.map((e, i) => (
                  <li key={i}>{e}</li>
                ))}
              </ul>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}
