import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { AnalyzingView } from "@/components/interview/report/AnalyzingView";
import { ReportView } from "@/components/interview/report/ReportView";
import { WorkSection } from "@/components/interview/report/WorkSection";
import { Card, PageHeader, PAGE, BackLink } from "@/components/ui";
import { PcOnlyNotice } from "@/components/interview/PcOnlyNotice";
import { publicLoop, store } from "@/lib/interview/interview";
import { loopNumber } from "@/lib/interview/interviewRoute";
import { ROUND_LABEL } from "@/lib/interview/interviewTypes";
import { roundWork } from "@/lib/interview/interviewWork";
import { isLocalHost } from "@/lib/server/localOnly";
import type { Metadata } from "next";

export function generateMetadata({ params }: { params: { n: string } }): Metadata {
  return { title: `Interview ${params.n}` };
}

export const dynamic = "force-dynamic";

// The page of one interview: its report when it is done, the analysing screen while the report is written, and the
// live room while there is still a round to play. A phone may read a finished report only.
export default function InterviewPage({ params }: { params: { n: string } }) {
  const n = loopNumber(params.n);
  const loop = n === null ? null : store.readLoop(n);
  if (n === null || !loop) notFound();

  const local = isLocalHost(headers().get("host"));
  if (loop.status === "done") return <ReportView loop={publicLoop(loop)} canEdit={local} />;
  if (!local) return <PcOnlyNotice />;
  if (loop.status === "analyzing") return <AnalyzingView n={n} />;
  if (loop.status === "abandoned") {
    // Stopped early: there is no report, but what was made in the rounds that were played is kept and shown (no hidden notes).
    const pub = publicLoop(loop);
    const worked = pub.rounds.filter((r) => (r.status === "done" || r.status === "break" || r.status === "live") && !roundWork(r).empty);
    return (
      <div className={PAGE}>
        <BackLink phoneOnly href="/interview">Interview</BackLink>
        <PageHeader title={`Interview ${n}`} subtitle="Stopped before every round was played, so there is no report." />
        {worked.length ? (
          <div className="space-y-5">
            {worked.map((r) => (
              <section key={r.i} aria-label={`Round ${r.i + 1}: ${ROUND_LABEL[r.type]}`}>
                <h2 className="mb-2 text-sm font-bold text-white">{`Round ${r.i + 1}: ${ROUND_LABEL[r.type]}`}</h2>
                <WorkSection n={n} round={r} />
              </section>
            ))}
          </div>
        ) : (
          <Card className="p-5 text-sm text-slate-300">Nothing was written, coded or drawn in the rounds that were played.</Card>
        )}
      </div>
    );
  }
  redirect(`/interview/${n}/live`);
}
