import { Skeleton } from "@/components/ui";
import { ARTICLE_WIDTH } from "./layout";

/** What the note area shows while a note is being prepared: the shape of a note. The tree and the rest of the page are already there. */
export function ArticleSkeleton() {
  return (
    <div role="status" aria-label="Loading the note" className="flex justify-center gap-10">
      <div className={`min-w-0 flex-1 ${ARTICLE_WIDTH}`}>
        <Skeleton className="h-3 w-40" />
        <Skeleton className="mt-5 h-10 w-3/4 rounded-lg" />
        <Skeleton className="mt-4 h-3 w-56" />
        <div className="mt-8 space-y-2.5">
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-[96%]" />
          <Skeleton className="h-4 w-[88%]" />
        </div>
        <Skeleton className="mt-8 h-6 w-1/3" />
        <div className="mt-4 space-y-2.5">
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-[92%]" />
        </div>
        <Skeleton className="mt-8 h-52 w-full rounded-2xl" />
      </div>
    </div>
  );
}
