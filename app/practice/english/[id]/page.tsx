import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { EnglishRecap } from "@/components/practice/english/EnglishRecap";
import { EnglishRoom } from "@/components/practice/english/EnglishRoom";
import { PcOnlyNotice } from "@/components/interview/PcOnlyNotice";
import { settled } from "@/lib/english/englishRecap";
import { englishStore } from "@/lib/english/englishStore";
import { store } from "@/lib/interview/interview";
import { loopNumber } from "@/lib/interview/interviewRoute";
import { isLocalHost } from "@/lib/server/localOnly";
import { HINT_MAX } from "@/lib/interview/interviewVocab";
import type { Metadata } from "next";

export function generateMetadata({ params }: { params: { id: string } }): Metadata {
  return { title: `English conversation ${params.id}` };
}

export const dynamic = "force-dynamic";

// A conversation that is not over opens as the room (PC only); one that is over opens as its recap.
export default function ConversationPage({ params }: { params: { id: string } }) {
  const id = loopNumber(params.id);
  const session = id === null ? null : englishStore.read(id);
  if (!session) notFound();
  if (session.endedAt) return <EnglishRecap initial={settled(session)} />;
  if (!isLocalHost(headers().get("host"))) {
    return <PcOnlyNotice title="Speaking practice runs on the PC" text="The microphone and the speech engine live on the computer the app runs on. Open this page there as localhost." href="/practice/english" label="Back to English" />;
  }
  // The voice and the way of taking turns are the ones chosen for the interviews. Nothing is recorded, and a person who stops to
  // find a word is given longer before the turn is taken to be over.
  const saved = store.readSettings();
  const settings = { ...saved, persona: "friendly" as const, audioRetention: "never" as const, endSilenceMs: Math.max(saved.endSilenceMs, 2500), revealEmotion: "after" as const };
  const hints = englishStore.words().map((w) => w.word).slice(0, HINT_MAX);
  return <EnglishRoom session={session} settings={settings} hints={hints} />;
}
