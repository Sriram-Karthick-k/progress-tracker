import { ROADMAPS } from "@/lib/learn/roadmap";
import { RoadmapView } from "./RoadmapView";
import type { Metadata } from "next";

export function generateMetadata({ params }: { params: { key: string } }): Metadata {
  const r = ROADMAPS.find((x) => x.key === params.key);
  return { title: r ? `${r.name} roadmap` : "Roadmap" };
}

export function generateStaticParams() {
  return ROADMAPS.map((r) => ({ key: r.key }));
}

export default function RoadmapTrackPage({ params }: { params: { key: string } }) {
  return <RoadmapView roadmapKey={params.key} />;
}
