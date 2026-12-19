import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { crumbs } from "@/lib/lessonPath";

export const folderHref = (folder: string) => (folder ? `/lessons?folder=${encodeURIComponent(folder)}` : "/lessons");

/** "Video lessons › DSA › Arrays": every part is a link, except the last one when it is the page itself (`here`). */
export function LessonCrumbs({ folder, here = false }: { folder: string; here?: boolean }) {
  const trail = [{ name: "Video lessons", href: folderHref(""), key: "top" }, ...crumbs(folder).map((c) => ({ name: c.name, href: folderHref(c.path), key: c.path }))];
  return (
    <nav aria-label="Folders" className="mb-4 flex flex-wrap items-center gap-1 text-sm text-slate-500">
      {trail.map((c, i, all) => {
        const last = i === all.length - 1;
        return (
          <span key={c.key} className="inline-flex items-center gap-1">
            {i > 0 && <ChevronRight size={13} className="text-slate-700" aria-hidden />}
            {last && here ? (
              <span aria-current="page" className="font-semibold text-slate-200">
                {c.name}
              </span>
            ) : (
              <Link href={c.href} className="transition hover:text-slate-200">
                {c.name}
              </Link>
            )}
          </span>
        );
      })}
    </nav>
  );
}
