import { LoopBuilder } from "@/components/interview/LoopBuilder";
import type { TopicOption, TopicOptions } from "@/components/interview/RoundRow";
import { store } from "@/lib/interview/interview";
import { RESOURCE_DOMAINS } from "@/lib/learn/resources";
import { allTopics, topicProgressId } from "@/lib/learn/resource-types";
import { PATTERN_ORDER, PROBLEMS } from "@/lib/problems/problems";
import { PRESETS, isOneOf } from "@/lib/interview/interviewTypes";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "New interview" };

export const dynamic = "force-dynamic";

/** The design topics the app already tracks under a resource domain, grouped by their section. */
function designOptions(key: "lld" | "hld"): TopicOption[] {
  const domain = RESOURCE_DOMAINS.find((d) => d.key === key);
  if (!domain) return [];
  return domain.sections.flatMap((s) => allTopics({ ...domain, sections: [s] }).map((t) => ({ ref: topicProgressId(domain.key, t.id), title: t.title, group: s.title })));
}

function dsaOptions(): TopicOption[] {
  const rank = (p: string) => {
    const i = PATTERN_ORDER.indexOf(p);
    return i < 0 ? PATTERN_ORDER.length : i;
  };
  return [...PROBLEMS]
    .sort((a, b) => rank(a.pattern) - rank(b.pattern) || a.order - b.order)
    .map((p) => ({ ref: p.id, title: `${p.title} (${p.difficulty})`, group: p.pattern }));
}

export default function NewInterviewPage({ searchParams }: { searchParams: { preset?: string } }) {
  const options: TopicOptions = { dsa: dsaOptions(), lld: designOptions("lld"), hld: designOptions("hld") };
  const preset = isOneOf(PRESETS, searchParams.preset) ? searchParams.preset : "auto";
  const saved = store.readSettings();
  return <LoopBuilder options={options} initialPreset={preset} persona={saved.persona} ceiling={saved.ceiling} />;
}
