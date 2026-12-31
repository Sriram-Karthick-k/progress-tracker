import { ROUNDS } from "@/lib/problems/seed-data";
import { RoundView } from "./RoundView";
import type { Metadata } from "next";

export function generateMetadata({ params }: { params: { key: string } }): Metadata {
  return { title: ROUNDS.find((r) => r.key === params.key)?.name ?? "Round" };
}

export const dynamicParams = false; // a round that is not in ROUNDS (like the removed behavioral one) is a 404

export function generateStaticParams() {
  return ROUNDS.map((r) => ({ key: r.key }));
}

export default function RoundPage({ params }: { params: { key: string } }) {
  return <RoundView roundKey={params.key} />;
}
