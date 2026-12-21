"use client";

import dynamic from "next/dynamic";
import type { AnyLesson as Lesson } from "@/lib/lesson/types";

// A lesson is a video. The video engine is big, so it is loaded when a lesson is opened and not with the rest of the app
// (and it only runs in the browser, hence a client component around it).
const LessonVideoPlayer = dynamic(() => import("./LessonVideoPlayer").then((m) => m.LessonVideoPlayer), {
  ssr: false,
  loading: () => <div className="aspect-video animate-pulse rounded-2xl border border-white/10 bg-white/[0.03]" aria-label="Loading the video" />,
});

export function LessonView({ slug, lesson }: { slug: string; lesson: Lesson }) {
  return <LessonVideoPlayer slug={slug} lesson={lesson} />;
}
