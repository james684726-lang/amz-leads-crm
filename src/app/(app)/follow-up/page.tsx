"use client";

import { useCRM } from "@/lib/store";
import { addDays, today } from "@/lib/utils";
import { LeadList } from "@/components/LeadRow";
import { Legend, PageHeader, Section } from "@/components/ui";

export default function FollowUpPage() {
  const { leads, applyFilters } = useCRM();
  const t = today();
  const week = addDays(t, 7);
  const ls = applyFilters(leads).filter((l) => l.next_followup_date);
  const by = (a: string | null, b: string | null) => (a || "").localeCompare(b || "");
  const overdue = ls.filter((l) => l.next_followup_date! < t).sort((a, b) => by(a.next_followup_date, b.next_followup_date));
  const due = ls.filter((l) => l.next_followup_date === t);
  const soon = ls.filter((l) => l.next_followup_date! > t && l.next_followup_date! <= week).sort((a, b) => by(a.next_followup_date, b.next_followup_date));
  return (
    <div>
      <PageHeader title="Follow up" sub="Everything with a next follow-up date" right={<Legend />} />
      <Section title="Overdue" count={overdue.length}><LeadList leads={overdue} empty="Nothing overdue 🎉" /></Section>
      <Section title="Due today" count={due.length}><LeadList leads={due} empty="Nothing due today." /></Section>
      <Section title="Coming up this week" count={soon.length}><LeadList leads={soon} empty="Nothing scheduled this week." /></Section>
    </div>
  );
}
