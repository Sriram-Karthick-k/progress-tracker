import { notFound } from "next/navigation";
import { ContestDetail } from "@/components/contest/ContestDetail";
import { getContests } from "@/lib/contests";

export const dynamic = "force-dynamic";

export default function ContestPage({ params }: { params: { n: string } }) {
  const n = Number(params.n);
  const all = getContests();
  const contest = Number.isInteger(n) ? all.find((c) => c.n === n) : undefined;
  if (!contest) notFound();
  const prev = [...all].reverse().find((c) => c.n < contest.n)?.n ?? null;
  const next = all.find((c) => c.n > contest.n)?.n ?? null;
  return <ContestDetail contest={contest} prev={prev} next={next} />;
}
