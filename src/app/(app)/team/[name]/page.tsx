"use client";

import { useParams } from "next/navigation";
import { useState } from "react";
import { useCRM } from "@/lib/store";
import { calledTodayIds } from "@/lib/logic";
import { same, today } from "@/lib/utils";
import { LeadList } from "@/components/LeadRow";
import { Legend, PageHeader, StatBox, StatRow } from "@/components/ui";

type F = "Assigned" | "Overdue" | "Due today" | "Called today";

export default function TeamCallsPage() {
  const name = decodeURIComponent(useParams<{ name: string }>().name);
  const { leads, activities, agents, applyFilters } = useCRM();
  const [f, setF] = useState<F>("Assigned");
  const agent = agents.find((a) => same(a.name, name));
  const t = today();
  const assigned = applyFilters(leads).filter((l) => same(l.call_task_agent, name));
  const called = calledTodayIds(activities);
  const groups: Record<F, typeof assigned> = {
    Assigned: assigned,
    Overdue: assigned.filter((l) => l.next_followup_date && l.next_followup_date < t),
    "Due today": assigned.filter((l) => l.next_followup_date === t || l.todo_date === t),
    "Called today": assigned.filter((l) => called.has(l.id)),
  };
  return (
    <div>
      <PageHeader title={`${name}'s calls`} sub={agent ? agent.role_label : "Leads assigned with “Assign to…”"} right={<Legend />} />
      <StatRow>
        {(Object.keys(groups) as F[]).map((k) => (
          <StatBox key={k} label={k} value={groups[k].length} active={f === k} onClick={() => setF(k)} />
        ))}
      </StatRow>
      <LeadList leads={groups[f]} empty={`No leads assigned to ${name} here. Use More → “Assign to…” on any lead.`} />
    </div>
  );
}
