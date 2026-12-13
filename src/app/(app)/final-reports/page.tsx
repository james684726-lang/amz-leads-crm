"use client";

import { useMemo, useState } from "react";
import { useCRM } from "@/lib/store";
import { addDays, fmtDate, today } from "@/lib/utils";
import { LeadList, LeadRow } from "@/components/LeadRow";
import { PageHeader, StatBox, StatRow } from "@/components/ui";
import type { Lead } from "@/lib/types";

type F = "All" | "Overdue" | "Today" | "Next 7 days" | "Later";

export default function FinalReportsPage() {
  const { leads, applyFilters, updateLead, logActivity, openLead, toast, canAdd, canEdit } = useCRM();
  const [filter, setFilter] = useState<F>("All");
  const [name, setName] = useState("");
  const [date, setDate] = useState(today());
  const t = today();
  const week = addDays(t, 7);

  const all = applyFilters(leads)
    .filter((l) => l.final_report_date)
    .sort((a, b) => a.final_report_date!.localeCompare(b.final_report_date!));
  const groups: Record<F, Lead[]> = {
    All: all,
    Overdue: all.filter((l) => l.final_report_date! < t),
    Today: all.filter((l) => l.final_report_date === t),
    "Next 7 days": all.filter((l) => l.final_report_date! > t && l.final_report_date! <= week),
    Later: all.filter((l) => l.final_report_date! > week),
  };

  const match = useMemo(() => {
    const s = name.trim().toLowerCase();
    return s ? leads.filter((l) => l.name.toLowerCase().includes(s)).slice(0, 6) : [];
  }, [name, leads]);

  const add = async () => {
    const exact = leads.find((l) => l.name.toLowerCase() === name.trim().toLowerCase()) || (match.length === 1 ? match[0] : null);
    if (!exact) return toast(match.length ? "Pick the client from the list" : "No client with that name – use “+ New client”", "error");
    if (await updateLead(exact.id, { final_report_date: date }, `Final report set for ${exact.name} · ${fmtDate(date)}`)) setName("");
  };

  const shown = (l: Lead) =>
    logActivity(
      l.id,
      "Final report shown",
      `Final report shown (was due ${fmtDate(l.final_report_date)})`,
      { final_report_date: null, last_report_shown: t, reports_shown_count: (l.reports_shown_count || 0) + 1 },
      "Report shown – logged",
    );

  return (
    <div>
      <PageHeader title="Final reports" sub="Clients waiting for their final report" />
      {canAdd && (
        <div className="card mb-4 flex flex-wrap items-end gap-2 p-3">
          <div className="relative min-w-[220px] flex-1">
            <label className="label">Client name</label>
            <input className="input" list="fr-clients" value={name} onChange={(e) => setName(e.target.value)} placeholder="Start typing…" />
            <datalist id="fr-clients">
              {match.map((m) => (
                <option key={m.id} value={m.name} />
              ))}
            </datalist>
          </div>
          <div>
            <label className="label">Date</label>
            <input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          <button className="btn btn-primary" onClick={add}>+ Add final report</button>
          <button className="btn" onClick={() => openLead(null, { final_report_date: date, name })}>+ New client</button>
        </div>
      )}
      <StatRow>
        {(Object.keys(groups) as F[]).map((k) => (
          <StatBox key={k} label={k} value={groups[k].length} active={filter === k} onClick={() => setFilter(k)} color={k === "Overdue" ? "#C0392B" : k === "Today" ? "#2F9E1F" : undefined} />
        ))}
      </StatRow>
      <LeadList
        leads={groups[filter]}
        empty="No final reports here."
        render={(l) => (
          <LeadRow
            lead={l}
            note={<span className={`text-xs ${l.final_report_date! < t ? "font-medium text-bad" : "text-olive"}`}>· Report {l.final_report_date! < t ? "overdue" : "due"} {fmtDate(l.final_report_date)}</span>}
            actions={canEdit ? <button className="btn btn-sm btn-primary mr-1" onClick={() => shown(l)}>Report shown</button> : null}
          />
        )}
      />
    </div>
  );
}
