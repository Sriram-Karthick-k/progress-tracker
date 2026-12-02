import { ContestsOverview } from "@/components/contest/ContestsOverview";
import { getContests, nextContestNumber } from "@/lib/contests";

// Contests are notes (content/notes/contest/*.md), read fresh on every request.
export const dynamic = "force-dynamic";

export default function ContestsPage() {
  return <ContestsOverview contests={getContests()} next={nextContestNumber()} />;
}
