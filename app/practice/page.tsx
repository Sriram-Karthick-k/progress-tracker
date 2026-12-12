import { PracticeHub } from "@/components/practice/PracticeHub";
import { getSessions, nextSessionNumber } from "@/lib/practice";
import { publicSession } from "@/lib/practiceParse";

// Practice sessions are notes (content/notes/practice/*.md), read fresh on every request.
export const dynamic = "force-dynamic";

export default function PracticePage() {
  return <PracticeHub sessions={getSessions().map(publicSession)} next={nextSessionNumber()} />;
}
