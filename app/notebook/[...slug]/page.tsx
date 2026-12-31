import { Suspense } from "react";
import { getNotesTree, getNote, type NoteNode } from "@/lib/notes/notes";
import { NotebookShell } from "@/components/notebook/NotebookShell";
import { NoteArticle } from "@/components/notebook/NoteArticle";
import { ArticleSkeleton } from "@/components/notebook/ArticleSkeleton";
import type { Metadata } from "next";

/** A note's title from the tree (a title read, not a render), so the page's title never waits for the note to be drawn. */
function titleIn(tree: NoteNode[], slug: string[]): string | null {
  const want = slug.join("/");
  for (const n of tree) {
    if (n.type === "note" && n.slug.join("/") === want) return n.title;
    if (n.type === "folder") {
      const found = titleIn(n.children, slug);
      if (found) return found;
    }
  }
  return null;
}

export function generateMetadata({ params }: { params: { slug: string[] } }): Metadata {
  return { title: titleIn(getNotesTree(), params.slug) ?? "Notebook" };
}

// No generateStaticParams: notes are edited on disk (in-app editor, or
// externally e.g. by an AI) after the build. force-dynamic alone doesn't
// override statically-listed params, so nothing gets pre-rendered here —
// every request reads content/notes/**.md fresh.
export const dynamic = "force-dynamic";
export const dynamicParams = true;

/** The note itself: reading and drawing the markdown (diagrams, code, tables) is the slow part, so it streams in on its own. */
async function Note({ slug }: { slug: string[] }) {
  const note = await getNote(slug);
  const editable = process.env.NEXT_PUBLIC_NOTES_READONLY !== "1";
  if (!note) return <div className="text-slate-400">Note not found.</div>;
  return <NoteArticle note={note} editable={editable} />;
}

// The tree and the frame are on screen at once; only the note area waits (and shows its own skeleton).
export default function NotePage({ params }: { params: { slug: string[] } }) {
  const tree = getNotesTree();
  const active = params.slug.join("/");
  return (
    <NotebookShell tree={tree} active={active}>
      <Suspense key={active} fallback={<ArticleSkeleton />}>
        <Note slug={params.slug} />
      </Suspense>
    </NotebookShell>
  );
}
