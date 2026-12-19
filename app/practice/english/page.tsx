import { EnglishHome } from "@/components/practice/english/EnglishHome";
import { summarize } from "@/lib/english";
import { englishStore } from "@/lib/englishStore";

// English practice: conversations are files (data/practice/english/*.json), read fresh on every request.
export const dynamic = "force-dynamic";

export default function EnglishPage() {
  return <EnglishHome sessions={englishStore.list().map(summarize)} words={englishStore.words()} />;
}
