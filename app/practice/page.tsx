import { PracticeHub } from "@/components/practice/PracticeHub";
import { browserSessions, getSessions, nextSessionNumber } from "@/lib/practice/practice";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Practice" };

// Practice sessions are notes (content/notes/practice/*.md), read fresh on every request.
export const dynamic = "force-dynamic";

export default function PracticePage() {
  return <PracticeHub sessions={browserSessions(getSessions())} next={nextSessionNumber()} />;
}
