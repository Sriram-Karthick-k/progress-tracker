import { Suspense } from "react";
import { getNotesTree, getNote, countNotes } from "@/lib/notes/notes";
import { NotebookShell } from "@/components/notebook/NotebookShell";
import { NotebookContent } from "@/components/notebook/NotebookContent";
import { NoteEditButton } from "@/components/notebook/NoteEditButton";
import { TableOfContents } from "@/components/notebook/TableOfContents";
import { ArticleSkeleton } from "@/components/notebook/ArticleSkeleton";
import { ARTICLE_WIDTH } from "@/components/notebook/layout";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Notebook" };

// Same reason as [...slug]/page.tsx: content/notes/**.md changes on disk
// after the build, so this must render fresh per request.
export const dynamic = "force-dynamic";

/** The welcome note and the title above it; reading and drawing the note is the slow part, so this streams in by itself. */
async function Index() {
  const welcome = await getNote(["welcome"]);
  const total = countNotes();
  const editable = process.env.NEXT_PUBLIC_NOTES_READONLY !== "1";

  return (
    <>
      {/* title row + article share one centred column, with the contents rail beside it */}
      <div className="flex justify-center gap-10">
        <div className={`min-w-0 flex-1 ${ARTICLE_WIDTH}`}>
          <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h1 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl">Notebook</h1>
              <p className="mt-1 text-sm text-slate-400">
                {total} note{total === 1 ? "" : "s"} · use the ✎ note button on any topic, or ＋ in the left panel.
              </p>
            </div>
            {editable && welcome && <NoteEditButton slug={["welcome"]} title={welcome.title} />}
          </div>

          {welcome ? (
            <article>
              <NotebookContent html={welcome.html} />
            </article>
          ) : (
            <p className="text-sm text-slate-500">Add markdown files under <code>content/notes/</code> to get started.</p>
          )}
        </div>
        {welcome && <TableOfContents headings={welcome.headings} />}
      </div>
    </>
  );
}

// The tree and the frame are on screen at once; only the note area waits (and shows its own skeleton).
export default function NotebookIndex() {
  return (
    <NotebookShell tree={getNotesTree()} active="">
      <Suspense fallback={<ArticleSkeleton />}>
        <Index />
      </Suspense>
    </NotebookShell>
  );
}
