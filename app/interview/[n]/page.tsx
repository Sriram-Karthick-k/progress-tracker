import Link from "next/link";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { AnalyzingView } from "@/components/interview/report/AnalyzingView";
import { ReportView } from "@/components/interview/report/ReportView";
import { PcOnlyNotice } from "@/components/interview/PcOnlyNotice";
import { publicLoop, store } from "@/lib/interview";
import { loopNumber } from "@/lib/interviewRoute";
import { isLocalHost } from "@/lib/localOnly";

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
    return (
      <div className="grid min-h-[60vh] place-items-center px-6 py-10 text-center">
        <div className="max-w-sm">
          <h1 className="text-lg font-bold text-white">This interview was stopped</h1>
          <p className="mt-2 text-sm text-slate-400">It ended before every round was played, so there is no report.</p>
          <Link href="/interview" className="mt-5 inline-flex h-9 items-center rounded-lg border border-white/10 bg-white/[0.04] px-4 text-sm font-semibold text-slate-200 hover:bg-white/[0.08]">
            Back to Interview
          </Link>
        </div>
      </div>
    );
  }
  redirect(`/interview/${n}/live`);
}
