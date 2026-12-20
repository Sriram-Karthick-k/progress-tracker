import { PracticeHub } from "@/components/practice/PracticeHub";
import { getSessions, nextSessionNumber } from "@/lib/practice";
import { publicSession } from "@/lib/practiceParse";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Practice" };

// Practice sessions are notes (content/notes/practice/*.md), read fresh on every request.
export const dynamic = "force-dynamic";

export default function PracticePage() {
  return <PracticeHub sessions={getSessions().map(publicSession)} next={nextSessionNumber()} />;
}
