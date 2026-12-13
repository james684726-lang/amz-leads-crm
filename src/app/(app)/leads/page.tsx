"use client";

import { useState } from "react";
import { useCRM } from "@/lib/store";
import { cx } from "@/lib/utils";
import { LeadList } from "@/components/LeadRow";
import { Legend, PageHeader } from "@/components/ui";

type Sort = "newest" | "oldest" | "name" | "updated";

export default function LeadsPage() {
  const { leads, applyFilters, openLead, canAdd } = useCRM();
  const [sort, setSort] = useState<Sort>("newest");
  const list = applyFilters(leads)
    .slice()
    .sort((a, b) =>
      sort === "name"
        ? a.name.localeCompare(b.name)
        : sort === "oldest"
          ? a.created_date.localeCompare(b.created_date)
          : sort === "updated"
            ? b.updated_at.localeCompare(a.updated_at)
            : b.created_date.localeCompare(a.created_date) || b.created_at.localeCompare(a.created_at),
    );
  return (
    <div>
      <PageHeader
        title="Leads"
        sub={`${list.length} leads · use the search and filters in the sidebar`}
        right={
          <>
            <div className="flex overflow-hidden rounded-md border border-line text-sm">
              {(["newest", "oldest", "updated", "name"] as Sort[]).map((s) => (
                <button key={s} className={cx("px-2.5 py-1 capitalize", sort === s ? "bg-olive text-sand" : "bg-card")} onClick={() => setSort(s)}>
                  {s === "updated" ? "Recently updated" : s === "name" ? "A–Z" : s}
                </button>
              ))}
            </div>
            {canAdd && <button className="btn btn-primary" onClick={() => openLead(null)}>+ Add lead</button>}
          </>
        }
      />
      <div className="mb-3"><Legend /></div>
      <LeadList leads={list} empty="No leads yet." />
    </div>
  );
}
