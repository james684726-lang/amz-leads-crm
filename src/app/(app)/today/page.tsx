"use client";

import { useMemo, useState } from "react";
import { useCRM } from "@/lib/store";
import { calledTodayIds, onTodayList } from "@/lib/logic";
import { addDays, isPastDay, today } from "@/lib/utils";
import { LeadList, LeadRow } from "@/components/LeadRow";
import { dialZoomPhone, openZoomMeeting } from "@/components/actions";
import { Bar, Legend, PageHeader, Section } from "@/components/ui";
import type { Lead } from "@/lib/types";

function reason(l: Lead) {
  const t = today();
  const r: string[] = [];
  if (l.todo_date && l.todo_date <= t) r.push("added");
  if (l.next_followup_date && l.next_followup_date <= t) r.push(isPastDay(l.next_followup_date) ? "follow-up overdue" : "follow-up today");
  if (l.final_report_date && l.final_report_date <= t) r.push(isPastDay(l.final_report_date) ? "final report overdue" : "final report today");
  return r.join(" · ");
}

export default function TodayPage() {
  const { leads, activities, applyFilters, updateLead, logActivity, openLog, openLead, toast, canAdd, canEdit } = useCRM();
  const [q, setQ] = useState("");
  const [pick, setPick] = useState<string | null>(null);

  const visible = applyFilters(leads);
  const done = calledTodayIds(activities);
  const pending = visible.filter((l) => onTodayList(l) && !done.has(l.id));
  const doneList = visible.filter((l) => done.has(l.id));
  const total = pending.length + doneList.length;

  const suggestions = useMemo(() => {
    if (q.trim().length < 2) return [];
    const s = q.toLowerCase();
    return leads.filter((l) => l.name.toLowerCase().includes(s) || (l.phone || "").includes(s) || (l.email || "").toLowerCase().includes(s)).slice(0, 8);
  }, [q, leads]);

  const add = async (id: string | null) => {
    const target = id ? leads.find((l) => l.id === id) : suggestions[0];
    if (!target) return toast("No client found with that name – use “+ New person”", "error");
    await updateLead(target.id, { todo_date: today(), dismissed_date: null }, `${target.name} added to today's calls`);
    setQ("");
    setPick(null);
  };

  const actions = (l: Lead) => (
    <>
      <button className="link-btn" onClick={() => (dialZoomPhone(l.phone) ? openLog(l.id, "Called – spoke") : toast("No phone number", "error"))}>Call</button>
      <button className="link-btn" onClick={openZoomMeeting}>Zoom</button>
      {canEdit && (
        <>
          <button className="link-btn" onClick={() => openLog(l.id, "Called – spoke")}>Spoke</button>
          <button
            className="link-btn"
            onClick={() =>
              logActivity(l.id, "Called – no answer", "", { next_followup_date: addDays(today(), 1), todo_date: null }, "No answer – moved to tomorrow")
            }
          >
            No answer
          </button>
          <button className="link-btn" onClick={() => updateLead(l.id, { next_followup_date: addDays(today(), 1), todo_date: null }, "Moved to tomorrow")}>
            Tomorrow
          </button>
          <button className="link-btn text-muted" onClick={() => updateLead(l.id, { todo_date: null, dismissed_date: today() }, "Removed from today")}>
            Remove
          </button>
        </>
      )}
    </>
  );

  return (
    <div>
      <PageHeader title="Today's calls" sub={new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })} right={<Legend />} />

      <div className="card mb-4 p-4">
        <div className="mb-2 flex items-center justify-between text-sm">
          <span className="font-medium">
            {doneList.length} of {total} calls done today
          </span>
          <span className="text-muted">{total ? Math.round((doneList.length / total) * 100) : 0}%</span>
        </div>
        <Bar value={doneList.length} max={total} color="#2F9E1F" />
        {canAdd && (
          <div className="relative mt-4 flex flex-wrap gap-2">
            <div className="relative min-w-[220px] flex-1">
              <input
                className="input"
                placeholder="Add a client – type a name…"
                value={q}
                onChange={(e) => {
                  setQ(e.target.value);
                  setPick(null);
                }}
                onKeyDown={(e) => e.key === "Enter" && add(pick)}
              />
              {suggestions.length > 0 && !pick && (
                <ul className="absolute z-20 mt-1 w-full overflow-hidden rounded-md border border-line bg-white shadow">
                  {suggestions.map((s) => (
                    <li key={s.id}>
                      <button
                        className="w-full px-3 py-1.5 text-left text-sm hover:bg-fill"
                        onClick={() => {
                          setPick(s.id);
                          setQ(s.name);
                        }}
                      >
                        {s.name} <span className="text-xs text-muted">· {s.stage}{s.phone ? ` · ${s.phone}` : ""}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <button className="btn btn-primary" onClick={() => add(pick)}>Add</button>
            <button className="btn" onClick={() => openLead(null, { todo_date: today() })}>+ New person</button>
          </div>
        )}
      </div>

      <Section title="To call" count={pending.length}>
        <LeadList
          leads={pending}
          empty="Nothing to call yet. Add clients above, or use “+ Add to today's calls” on any lead."
          render={(l) => <LeadRow lead={l} hideDefaultActions actions={actions(l)} note={<span className="text-xs text-muted/80">· {reason(l)}</span>} />}
        />
      </Section>

      <Section title="Done today" count={doneList.length}>
        <LeadList leads={doneList} empty="No calls logged yet today." />
      </Section>
    </div>
  );
}
