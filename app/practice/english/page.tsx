import { EnglishHome } from "@/components/practice/english/EnglishHome";
import { summarize } from "@/lib/english/english";
import { englishStore } from "@/lib/english/englishStore";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "English practice" };

// English practice: conversations are files (data/practice/english/*.json), read fresh on every request.
export const dynamic = "force-dynamic";

export default function EnglishPage() {
  return <EnglishHome sessions={englishStore.list().map(summarize)} words={englishStore.words()} />;
}
