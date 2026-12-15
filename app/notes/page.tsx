import { listNotes } from "@/lib/notes";
import { BookmarksClient } from "@/components/BookmarksClient";

// Notes are edited on disk after the build, so the list of titles must be read per request.
export const dynamic = "force-dynamic";

export default function BookmarksPage() {
  return <BookmarksClient notes={listNotes()} />;
}
