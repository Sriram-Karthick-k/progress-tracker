import { notFound } from "next/navigation";
import { PageHeader, PAGE } from "@/components/ui";
import { EmptyState } from "@/components/ui/EmptyState";
import { GenerateLesson } from "@/components/lesson/GenerateLesson";
import { FolderTile, LessonCard } from "@/components/lesson/LessonCard";
import { LessonBack } from "@/components/lesson/LessonCrumbs";
import { NewFolder } from "@/components/lesson/NewFolder";
import { folderView, matchFolder, readTree } from "@/lib/lesson/lessons";
import { folderLabel, parentOf } from "@/lib/lesson/lessonPath";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Video lessons" };

export const dynamic = "force-dynamic"; // a lesson or folder added or changed shows up on the next visit

const EDITABLE = process.env.NEXT_PUBLIC_NOTES_READONLY !== "1";
const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function Heading({ n, children }: { n: number; children: string }) {
  return (
    <h2 className="mb-3 flex items-center gap-2 text-base font-semibold tracking-tight text-white">
      {children}
      <span className="rounded-full bg-white/[0.06] px-1.5 py-0.5 text-2xs font-semibold tabular-nums text-slate-400">{n}</span>
    </h2>
  );
}

export default function LessonsPage({ searchParams }: { searchParams: { folder?: string; new?: string } }) {
  const tree = readTree();
  const wanted = typeof searchParams.folder === "string" ? searchParams.folder : "";
  const folder = wanted ? matchFolder(tree, wanted) : "";
  if (folder === null) notFound();
  const view = folderView(tree, folder)!;
  const total = tree.lessons.filter((l) => l.folder === folder || l.folder.startsWith(`${folder}/`)).length;

  return (
    <div className={PAGE}>
      {folder && <LessonBack to={parentOf(folder)} />}

      <PageHeader
        title={folderLabel(folder)}
        subtitle={folder ? `${count(total, "video")} in this folder.` : "Short animated videos with a voice-over, kept in folders."}
        actions={
          EDITABLE && (
            <>
              <NewFolder parent={folder} openOnLoad={searchParams.new === "folder"} />
              <GenerateLesson folder={folder} folders={tree.folders} openOnLoad={searchParams.new === "video"} />
            </>
          )
        }
      />

      {view.folders.length === 0 && view.lessons.length === 0 ? (
        <EmptyState art="video" title={folder ? `${folderLabel(folder)} is empty` : "No videos yet"}>
          {EDITABLE ? "Use Generate video to make the first video here, or New folder to organise." : "Lessons are JSON files in content/lessons."}
        </EmptyState>
      ) : (
        <div className="space-y-8">
          {view.folders.length > 0 && (
            <section aria-label="Folders">
              <Heading n={view.folders.length}>Folders</Heading>
              <div className="stagger grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
                {view.folders.map((f) => (
                  <FolderTile key={f.path} folder={f} editable={EDITABLE} />
                ))}
              </div>
            </section>
          )}

          {view.lessons.length > 0 && (
            <section aria-label="Videos">
              <Heading n={view.lessons.length}>Videos</Heading>
              <div className="stagger grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
                {view.lessons.map((entry) => (
                  <LessonCard key={entry.slug} entry={entry} editable={EDITABLE} />
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
