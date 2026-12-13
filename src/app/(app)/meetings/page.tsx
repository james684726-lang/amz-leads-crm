"use client";

import { useMemo, useState } from "react";
import { useCRM } from "@/lib/store";
import { MEETING_STATUSES, STATUS_COLORS } from "@/lib/constants";
import { addDays, cx, fmtDate, monthKey, monthLabel, today } from "@/lib/utils";
import { LeadList } from "@/components/LeadRow";
import { Legend, PageHeader, Section, StatBox, StatRow } from "@/components/ui";
import type { Lead } from "@/lib/types";

const timeKey = (l: Lead) => {
  const m = (l.meeting_time || "").match(/(\d+):(\d+)\s*(AM|PM)/i);
  if (!m) return "99:99";
  let h = Number(m[1]) % 12;
  if (m[3].toUpperCase() === "PM") h += 12;
  return `${String(h).padStart(2, "0")}:${m[2]}`;
};
const sortMeet = (a: Lead, b: Lead) => (a.meeting_date || "").localeCompare(b.meeting_date || "") || timeKey(a).localeCompare(timeKey(b));

export default function MeetingsPage() {
  const { leads, applyFilters } = useCRM();
  const [view, setView] = useState<"all" | "date">("all");
  const [status, setStatus] = useState("");
  const [month, setMonth] = useState("");
  const [day, setDay] = useState<string | null>(null);
  const t = today();

  const base = applyFilters(leads).filter((l) => l.meeting_date || l.meeting_status);
  const months = useMemo(
    () => Array.from(new Set(base.filter((l) => l.meeting_date).map((l) => monthKey(l.meeting_date!)))).sort().reverse(),
    [base],
  );
  const byMonth = month ? base.filter((l) => l.meeting_date && monthKey(l.meeting_date) === month) : base;
  const list = (status ? byMonth.filter((l) => l.meeting_status === status) : byMonth).slice().sort(sortMeet);
  const upcoming = list.filter((l) => !l.meeting_date || l.meeting_date >= t);
  const past = list.filter((l) => l.meeting_date && l.meeting_date < t).reverse();
  const days = Array.from({ length: 14 }, (_, i) => addDays(t, i));

  return (
    <div>
      <PageHeader
        title="Meetings"
        right={
          <>
            <div className="flex overflow-hidden rounded-md border border-line">
              <button className={cx("px-3 py-1 text-sm", view === "all" ? "bg-olive text-sand" : "bg-card")} onClick={() => setView("all")}>All meetings</button>
              <button className={cx("px-3 py-1 text-sm", view === "date" ? "bg-olive text-sand" : "bg-card")} onClick={() => setView("date")}>By date (calendar)</button>
            </div>
            <select className="input !w-auto" value={month} onChange={(e) => setMonth(e.target.value)}>
              <option value="">All months</option>
              {months.map((m) => (
                <option key={m} value={m}>{monthLabel(m)}</option>
              ))}
            </select>
          </>
        }
      />
      <StatRow>
        <StatBox label="All" value={byMonth.length} active={!status} onClick={() => setStatus("")} />
        {MEETING_STATUSES.map((s) => (
          <StatBox key={s} label={s} color={STATUS_COLORS[s]} value={byMonth.filter((l) => l.meeting_status === s).length} active={status === s} onClick={() => setStatus(status === s ? "" : s)} />
        ))}
      </StatRow>
      <div className="mb-3"><Legend /></div>

      {view === "all" ? (
        <>
          <Section title="Upcoming" count={upcoming.length}><LeadList leads={upcoming} empty="No upcoming meetings." /></Section>
          <details className="mb-6">
            <summary className="mb-2 cursor-pointer text-sm font-semibold uppercase tracking-wide text-muted">Past meetings ({past.length})</summary>
            <LeadList leads={past} empty="No past meetings." />
          </details>
        </>
      ) : (
        <>
          <div className="mb-4 flex gap-1.5 overflow-x-auto pb-1">
            <button className={cx("chip", !day && "chip-active")} onClick={() => setDay(null)}>Next 14 days</button>
            {days.map((d) => {
              const n = list.filter((l) => l.meeting_date === d).length;
              return (
                <button key={d} className={cx("chip whitespace-nowrap", day === d && "chip-active")} onClick={() => setDay(d)}>
                  {d === t ? "Today" : fmtDate(d)} {n > 0 && <b>· {n}</b>}
                </button>
              );
            })}
          </div>
          {(day ? [day] : days).map((d) => {
            const items = list.filter((l) => l.meeting_date === d);
            if (!day && !items.length) return null;
            return (
              <Section key={d} title={d === t ? `Today · ${fmtDate(d)}` : fmtDate(d)} count={items.length}>
                <LeadList leads={items} empty="No meetings this day." />
              </Section>
            );
          })}
          {!day && !days.some((d) => list.some((l) => l.meeting_date === d)) && <p className="text-sm text-muted">No meetings in the next 14 days.</p>}
          <details>
            <summary className="mb-2 cursor-pointer text-sm font-semibold uppercase tracking-wide text-muted">Past meetings ({past.length})</summary>
            <LeadList leads={past} />
          </details>
        </>
      )}
    </div>
  );
}
