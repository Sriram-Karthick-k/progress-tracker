import { BackLink } from "@/components/ui";
import { folderLabel } from "@/lib/lesson/lessonPath";

export const folderHref = (folder: string) => (folder ? `/lessons?folder=${encodeURIComponent(folder)}` : "/lessons");

/** The way back from a folder or a video: the same back link as every other page, named after the folder it goes to ("Video lessons" is the top). */
export function LessonBack({ to }: { to: string }) {
  return <BackLink href={folderHref(to)}>{folderLabel(to)}</BackLink>;
}
