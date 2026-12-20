"use client";

import { GitBranch } from "lucide-react";
import { resourceDomainByKey } from "@/lib/learn";
import { ResourceDomainView } from "@/components/learn/ResourceList";
import { domainIcon } from "@/components/learn/domainIcons";
import { PAGE, BackLink, ButtonLink } from "@/components/ui";

export function DomainView({ domainKey }: { domainKey: string }) {
  const domain = resourceDomainByKey(domainKey);

  if (!domain) {
    return <div className="px-8 py-16 text-center text-slate-400">Unknown resource.</div>;
  }

  const Icon = domainIcon(domain.icon);

  return (
    <div className={PAGE}>
      <BackLink phoneOnly href="/resources">All resources</BackLink>

      <div className="mb-7 flex flex-wrap items-center gap-6">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-3">
            <div className={`grid h-10 w-10 place-items-center rounded-xl bg-gradient-to-br text-onaccent shadow-card ${domain.accent}`}>
              <Icon size={20} />
            </div>
            <h1 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl">{domain.name}</h1>
          </div>
          <p className="mt-2 max-w-2xl text-sm text-slate-400">{domain.tagline}</p>
          <p className="mt-2 text-xs text-slate-600">
            All links are free. Mark a topic once you&apos;ve worked through its resources.
          </p>
          <ButtonLink size="sm" href={`/roadmap/${domain.key}`} className="mt-3">
            <GitBranch size={14} /> View the guided roadmap
          </ButtonLink>
        </div>
      </div>

      <ResourceDomainView domain={domain} />
    </div>
  );
}
