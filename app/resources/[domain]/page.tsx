import { RESOURCE_DOMAINS } from "@/lib/learn";
import { DomainView } from "./DomainView";
import type { Metadata } from "next";

export function generateMetadata({ params }: { params: { domain: string } }): Metadata {
  return { title: RESOURCE_DOMAINS.find((d) => d.key === params.domain)?.name ?? "Resources" };
}

export function generateStaticParams() {
  return RESOURCE_DOMAINS.map((d) => ({ domain: d.key }));
}

export default function TopicDomainPage({ params }: { params: { domain: string } }) {
  return <DomainView domainKey={params.domain} />;
}
