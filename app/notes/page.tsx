import { listNotes } from "@/lib/notes/notes";
import { BookmarksClient } from "@/components/bookmarks/BookmarksClient";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Bookmarks" };

// Notes are edited on disk after the build, so the list of titles must be read per request.
export const dynamic = "force-dynamic";

export default function BookmarksPage() {
  return <BookmarksClient notes={listNotes()} />;
}
