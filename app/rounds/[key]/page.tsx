import { ROUNDS } from "@/lib/seed-data";
import { RoundView } from "./RoundView";

export const dynamicParams = false; // a round that is not in ROUNDS (like the removed behavioral one) is a 404

export function generateStaticParams() {
  return ROUNDS.map((r) => ({ key: r.key }));
}

export default function RoundPage({ params }: { params: { key: string } }) {
  return <RoundView roundKey={params.key} />;
}
