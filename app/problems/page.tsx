"use client";

import { Suspense } from "react";
import Link from "next/link";
import { GitBranch, Boxes } from "lucide-react";
import { PageHeader, PAGE, ButtonLink } from "@/components/ui";
import { ProblemsClient } from "@/components/problems/ProblemsClient";
import { LeetCodeStatus } from "@/components/problems/LeetCodeSync";
import { PROBLEMS } from "@/lib/problems/seed-data";
import { useProgress } from "@/components/progress/ProgressProvider";
import { usePracticeProblems } from "@/components/problems/usePracticeProblems";

export default function ProblemsPage() {
  const { get } = useProgress();
  const { extras } = usePracticeProblems(); // practice problems that are not built in are part of the list too
  const all = [...PROBLEMS, ...extras];
  const solved = all.filter((p) => get(p.id).status === "DONE").length;

  return (
    <div className={PAGE}>
      <PageHeader
        title="LeetCode Problems"
        subtitle={`${solved} of ${all.length} solved · filter by company, pattern, difficulty or status.`}
        actions={
          <>
            <ButtonLink size="sm" href="/roadmap/dsa">
              <GitBranch size={15} /> DSA roadmap
            </ButtonLink>
            <ButtonLink size="sm" href="/resources/ds-algo">
              <Boxes size={15} /> Data Structures
            </ButtonLink>
          </>
        }
      />
      <LeetCodeStatus />
      {/* Suspense: useSearchParams() requires a boundary during static prerender */}
      <Suspense>
        <ProblemsClient />
      </Suspense>
    </div>
  );
}
