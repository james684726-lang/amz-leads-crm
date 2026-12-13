"use client";

import { useParams } from "next/navigation";
import { useCRM } from "@/lib/store";
import { STAGE_PAGES } from "@/lib/constants";
import { money } from "@/lib/utils";
import { LeadList } from "@/components/LeadRow";
import { Legend, PageHeader } from "@/components/ui";

export default function StagePage() {
  const { slug } = useParams<{ slug: string }>();
  const cfg = STAGE_PAGES[slug];
  const { leads, applyFilters } = useCRM();
  if (!cfg) return <div className="text-sm text-muted">Page not found.</div>;
  const list = applyFilters(leads).filter((l) => l.stage === cfg.stage);
  const pending = list.reduce((s, l) => s + (Number(l.pending_amount) || 0), 0);
  return (
    <div>
      <PageHeader title={cfg.title} sub={`${list.length} clients · ${money(pending)} pending`} right={<Legend />} />
      <LeadList leads={list} empty={`No leads in “${cfg.stage}”.`} />
    </div>
  );
}
