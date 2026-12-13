"use client";

import { useState, type ReactNode } from "react";
import type { Lead } from "@/lib/types";
import { useCRM } from "@/lib/store";
import { STAGES, STATUS_COLORS } from "@/lib/constants";
import { cx, fmtDate, isPastDay, isToday, money, prettyPhone, today } from "@/lib/utils";
import { copyNumber, dialZoomPhone, openZoomMeeting } from "./actions";

export function meetingLabel(l: Lead): { text: string; tone: "olive" | "green" | "red" | "muted" } | null {
  if (l.meeting_date) {
    const when = isToday(l.meeting_date) ? "Today" : fmtDate(l.meeting_date);
    const parts = [when, l.meeting_time, l.meeting_time && l.time_zone].filter(Boolean);
    return {
      text: parts.length > 2 ? `${parts[0]} · ${parts[1]} ${parts[2]}` : parts.join(" · "),
      tone: isToday(l.meeting_date) ? "green" : "olive",
    };
  }
  if (l.next_followup_date) {
    if (isPastDay(l.next_followup_date)) return { text: `Overdue · ${fmtDate(l.next_followup_date)}`, tone: "red" };
    return {
      text: `Next: ${l.next_step_type || "Call"} · ${isToday(l.next_followup_date) ? "Today" : fmtDate(l.next_followup_date)}`,
      tone: isToday(l.next_followup_date) ? "green" : "muted",
    };
  }
  return null;
}

const toneClass = { olive: "text-olive", green: "text-ok font-medium", red: "text-bad font-medium", muted: "text-muted" };

export function keyFields(l: Lead): string[] {
  const f: string[] = [];
  if (l.phone) f.push(prettyPhone(l.phone));
  if (l.email) f.push(l.email);
  if (Number(l.pending_amount) > 0) f.push(`Pending ${money(l.pending_amount)}`);
  if (l.closer) f.push(`Closer: ${l.closer}`);
  if (l.call_task_agent) f.push(`Call task: ${l.call_task_agent}`);
  if (l.final_report_date) f.push(`Final report ${fmtDate(l.final_report_date)}`);
  if (l.verification) f.push(l.verification);
  return f.slice(0, 5);
}

export function LeadRow({
  lead,
  actions,
  hideDefaultActions,
  note,
}: {
  lead: Lead;
  actions?: ReactNode;
  hideDefaultActions?: boolean;
  note?: ReactNode;
}) {
  const { openLead, openLog, openEmail, openSms, updateLead, toast, agents, canEdit } = useCRM();
  const [more, setMore] = useState(false);
  const ml = meetingLabel(lead);
  const stripe = lead.meeting_status ? STATUS_COLORS[lead.meeting_status] : "transparent";

  const call = () => {
    if (!dialZoomPhone(lead.phone)) return toast("No phone number on this lead", "error");
    openLog(lead.id, "Called – spoke");
  };

  return (
    <div className="group relative border-b border-line bg-card last:border-b-0 hover:bg-[#F8F6F0]">
      <span className="absolute inset-y-0 left-0 w-[3px]" style={{ background: stripe }} />
      <div className="flex flex-col gap-2 py-2.5 pl-4 pr-3 sm:flex-row sm:items-center">
        <button className="min-w-0 flex-1 text-left" onClick={() => openLead(lead.id)}>
          <div className="flex flex-wrap items-baseline gap-x-2 text-sm">
            <span className="font-semibold">{lead.name || "Unnamed"}</span>
            <span className="text-xs text-muted">· {lead.stage}</span>
            {ml && <span className={cx("text-xs", toneClass[ml.tone])}>· {ml.text}</span>}
            {note}
          </div>
          <div className="truncate text-xs text-muted">{keyFields(lead).join("  ·  ") || "No contact details"}</div>
          {lead.last_note && <div className="truncate text-xs text-muted/70">{lead.last_note}</div>}
        </button>
        <div className="flex shrink-0 flex-wrap items-center gap-0.5">
          {actions}
          {!hideDefaultActions && (
            <>
              <button className="link-btn" onClick={call}>Call</button>
              <button className="link-btn" onClick={() => openEmail(lead.id)}>Email</button>
              {canEdit && <button className="link-btn" onClick={() => openLog(lead.id)}>Log</button>}
            </>
          )}
          <button className={cx("link-btn", more && "bg-fill")} onClick={() => setMore((m) => !m)}>
            More
          </button>
        </div>
      </div>
      {more && (
        <div className="flex flex-wrap items-center gap-1.5 border-t border-dashed border-line px-4 py-2">
          <button className="btn btn-sm" onClick={() => openSms(lead.id)}>Text/SMS</button>
          <button
            className="btn btn-sm"
            onClick={async () => toast((await copyNumber(lead)) && lead.phone ? "Number copied" : "No number to copy")}
          >
            Copy #
          </button>
          <button className="btn btn-sm" onClick={openZoomMeeting}>Zoom</button>
          {hideDefaultActions && (
            <>
              <button className="btn btn-sm" onClick={call}>Call</button>
              <button className="btn btn-sm" onClick={() => openEmail(lead.id)}>Email</button>
            </>
          )}
          {canEdit && (
            <>
              <button
                className="btn btn-sm"
                onClick={() => updateLead(lead.id, { todo_date: today(), dismissed_date: null }, "Added to today's calls")}
              >
                + Add to today&apos;s calls
              </button>
              <select
                className="input !w-auto !py-1 text-xs"
                value={lead.call_task_agent || ""}
                onChange={(e) =>
                  updateLead(
                    lead.id,
                    { call_task_agent: e.target.value || null },
                    e.target.value ? `Assigned to ${e.target.value}` : "Assignment removed",
                  )
                }
              >
                <option value="">Assign to…</option>
                {agents
                  .filter((a) => !a.hidden)
                  .map((a) => (
                    <option key={a.id} value={a.name}>
                      {a.name} ({a.role_label})
                    </option>
                  ))}
              </select>
              <select
                className="input !w-auto !py-1 text-xs"
                value={lead.stage}
                onChange={(e) => updateLead(lead.id, { stage: e.target.value }, `Moved to ${e.target.value}`)}
              >
                {STAGES.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </>
          )}
        </div>
      )}
    </div>
  );
}

export function LeadList({
  leads,
  empty = "No leads here yet.",
  render,
  limit = 300,
}: {
  leads: Lead[];
  empty?: ReactNode;
  render?: (l: Lead) => ReactNode;
  limit?: number;
}) {
  const [show, setShow] = useState(limit);
  if (!leads.length) return <div className="card px-4 py-8 text-center text-sm text-muted">{empty}</div>;
  return (
    <div className="card overflow-hidden">
      {leads.slice(0, show).map((l) => (render ? <div key={l.id}>{render(l)}</div> : <LeadRow key={l.id} lead={l} />))}
      {leads.length > show && (
        <button className="w-full py-2 text-xs text-muted hover:bg-fill" onClick={() => setShow((s) => s + limit)}>
          Show more ({leads.length - show} left)
        </button>
      )}
    </div>
  );
}
