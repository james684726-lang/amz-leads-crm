import type { Activity, Lead } from "./types";
import { CALL_KINDS } from "./constants";
import { isoIsToday, today } from "./utils";

/** Is this lead on today's call list? (starts empty; only added / due leads) */
export function onTodayList(l: Lead): boolean {
  const t = today();
  if (l.dismissed_date === t) return false;
  return (
    (!!l.todo_date && l.todo_date <= t) ||
    (!!l.next_followup_date && l.next_followup_date <= t) ||
    (!!l.final_report_date && l.final_report_date <= t)
  );
}

/** Lead ids that got a call logged today */
export function calledTodayIds(activities: Activity[]): Set<string> {
  const s = new Set<string>();
  for (const a of activities) if (CALL_KINDS.includes(a.kind) && isoIsToday(a.date)) s.add(a.lead_id);
  return s;
}

export function todayPending(leads: Lead[], activities: Activity[]) {
  const done = calledTodayIds(activities);
  return leads.filter((l) => onTodayList(l) && !done.has(l.id));
}

export function matchesSearch(l: Lead, q: string): boolean {
  if (!q) return true;
  const s = q.toLowerCase();
  const qd = s.replace(/\D/g, "");
  const hay = [l.name, l.email, l.company, l.sdr, l.closer, l.call_task_agent, l.notes, l.team_notes, l.last_note]
    .join(" ")
    .toLowerCase();
  if (hay.includes(s)) return true;
  return qd.length >= 3 && (l.phone || "").replace(/\D/g, "").includes(qd);
}

export function matchesAgent(l: Lead, agent: string) {
  if (!agent) return true;
  const a = agent.toLowerCase();
  return [l.sdr, l.closer, l.call_task_agent].some((x) => (x || "").toLowerCase() === a);
}
