import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { LiveRoom } from "@/components/interview/LiveRoom";
import { PcOnlyNotice } from "@/components/interview/PcOnlyNotice";
import { publicLoop, store } from "@/lib/interview/interview";
import { loopNumber } from "@/lib/interview/interviewRoute";
import { vocabFor } from "@/lib/interview/interviewVocab";
import { isLocalHost } from "@/lib/server/localOnly";
import type { Metadata } from "next";

export function generateMetadata({ params }: { params: { n: string } }): Metadata {
  return { title: `Interview ${params.n} · live` };
}

export const dynamic = "force-dynamic";

export default function LivePage({ params, searchParams }: { params: { n: string }; searchParams: { go?: string } }) {
  const n = loopNumber(params.n);
  const loop = n === null ? null : store.readLoop(n);
  if (!loop) notFound();
  if (!isLocalHost(headers().get("host"))) return <PcOnlyNotice />;
  // an interview with no round left to play has its report (or the wait for it) on the main page
  if (["analyzing", "done", "abandoned"].includes(loop.status)) redirect(`/interview/${loop.n}`);
  const pub = publicLoop(loop);
  // the round being played, or the next one to play, or the one the loop was last at
  const round = pub.rounds.find((r) => r.status === "live") ?? pub.rounds.find((r) => r.status === "pending") ?? pub.rounds[pub.currentRound] ?? pub.rounds[0];
  if (!round) notFound();
  // the final interview is about my own projects, so their names and stack are words to listen for
  // and the skills named in the job description, when the interview was planned from one, matter in every kind of round
  const mine = [...(round.type === "final" ? store.readProfile().projects.flatMap((p) => [p.name, ...p.stack]) : []), ...(loop.job?.skills ?? [])];
  return <LiveRoom key={round.i} loop={pub} roundIndex={round.i} words={vocabFor(round.type, mine)} autoStart={searchParams.go === "1"} />;
}
