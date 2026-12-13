"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { useCRM } from "@/lib/store";
import { addDays, category, cx, fmtDate, monthKey, monthLabel, parseYmd, same, startOfMonth, startOfWeek, today, ymd } from "@/lib/utils";
import { LeadList } from "@/components/LeadRow";
import { Legend, PageHeader, Section, StatBox, StatRow } from "@/components/ui";
import type { Lead } from "@/lib/types";

type Period = "Today" | "This week" | "This month" | "All time";
type View = "calendar" | "weekly" | "monthly" | "tasks";
const CATS = ["Accepted", "Not accepted", "Call back", "Closed", "Normal"] as const;
const CAT_LABEL: Record<string, string> = { Accepted: "Accepted meetings", "Not accepted": "Not accepted", "Call back": "Call back", Closed: "Closed", Normal: "Normal leads" };

function counts(list: Lead[]) {
  const c = { total: list.length, Accepted: 0, "Not accepted": 0, "Call back": 0, Closed: 0, Normal: 0 } as Record<string, number>;
  for (const l of list) c[category(l)]++;
  return c;
}

export default function AgentPortal() {
  const name = decodeURIComponent(useParams<{ name: string }>().name);
  const { leads, agents, applyFilters, openLead, canAdd } = useCRM();
  const agent = agents.find((a) => same(a.name, name));
  const [period, setPeriod] = useState<Period>("All time");
  const [cat, setCat] = useState("");
  const [view, setView] = useState<View>("calendar");
  const [day, setDay] = useState<string | null>(null);
  const [cursor, setCursor] = useState(startOfMonth());

  const t = today();
  const all = applyFilters(leads).filter((l) => same(l.sdr, name) || (agent?.role_label !== "SDR" && same(l.closer, name)));
  const from = period === "Today" ? t : period === "This week" ? startOfWeek() : period === "This month" ? startOfMonth() : "0000";
  const inPeriod = all.filter((l) => l.created_date >= from);
  const c = counts(inPeriod);
  let shown = cat ? inPeriod.filter((l) => category(l) === cat) : inPeriod;
  if (day) shown = all.filter((l) => l.created_date === day && (!cat || category(l) === cat));

  /* ---- calendar grid ---- */
  const first = parseYmd(cursor);
  const gridStart = addDays(cursor, -((first.getDay() + 6) % 7));
  const cells = Array.from({ length: 42 }, (_, i) => addDays(gridStart, i));
  const curMonth = monthKey(cursor);
  const moveMonth = (n: number) => {
    const d = parseYmd(cursor);
    d.setMonth(d.getMonth() + n);
    setCursor(ymd(new Date(d.getFullYear(), d.getMonth(), 1)));
  };

  /* ---- reports ---- */
  const weeks = Array.from({ length: 12 }, (_, i) => addDays(startOfWeek(), -7 * i));
  const months = Array.from({ length: 12 }, (_, i) => {
    const d = new Date();
    d.setDate(1);
    d.setMonth(d.getMonth() - i);
    return ymd(d).slice(0, 7);
  });
  const tasks = applyFilters(leads).filter((l) => same(l.call_task_agent, name));

  const reportTable = (rows: { label: string; list: Lead[] }[]) => (
    <div className="card overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="bg-fill/60 text-xs text-muted">
          <tr>
            <th className="px-3 py-2 text-left">Period</th>
            <th className="px-3 py-2 text-right">Total</th>
            {CATS.map((k) => (
              <th key={k} className="px-3 py-2 text-right">{CAT_LABEL[k]}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const rc = counts(r.list);
            return (
              <tr key={r.label} className="border-t border-line">
                <td className="px-3 py-1.5">{r.label}</td>
                <td className="px-3 py-1.5 text-right font-semibold">{rc.total}</td>
                {CATS.map((k) => (
                  <td key={k} className="px-3 py-1.5 text-right">{rc[k] || ""}</td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );

  return (
    <div>
      <PageHeader
        title={`${name}'s portal`}
        sub={<Link href="/agents" className="underline">← All agents</Link>}
        right={
          canAdd && (
            <button className="btn btn-primary" onClick={() => openLead(null, { sdr: name, created_date: day || t })}>
              + Add lead for {name}
            </button>
          )
        }
      />

      <StatRow>
        {(["Today", "This week", "This month", "All time"] as Period[]).map((p) => (
          <StatBox
            key={p}
            label={p}
            value={all.filter((l) => l.created_date >= (p === "Today" ? t : p === "This week" ? startOfWeek() : p === "This month" ? startOfMonth() : "0000")).length}
            active={period === p && !day}
            onClick={() => {
              setPeriod(p);
              setDay(null);
            }}
          />
        ))}
      </StatRow>
      <StatRow>
        <StatBox label="Total" value={c.total} active={!cat} onClick={() => setCat("")} />
        {CATS.map((k) => (
          <StatBox key={k} label={CAT_LABEL[k]} value={c[k]} active={cat === k} onClick={() => setCat(cat === k ? "" : k)} />
        ))}
      </StatRow>

      <div className="mb-3 flex flex-wrap gap-1">
        {([
          ["calendar", "Calendar"],
          ["weekly", "Weekly report"],
          ["monthly", "Monthly report"],
          ["tasks", `Call tasks (${tasks.length})`],
        ] as [View, string][]).map(([v, label]) => (
          <button key={v} className={cx("chip", view === v && "chip-active")} onClick={() => setView(v)}>{label}</button>
        ))}
      </div>

      {view === "calendar" && (
        <div className="card mb-6 p-3">
          <div className="mb-2 flex items-center justify-between">
            <button className="btn btn-sm" onClick={() => moveMonth(-1)}>‹</button>
            <div className="font-semibold">{monthLabel(curMonth)}</div>
            <button className="btn btn-sm" onClick={() => moveMonth(1)}>›</button>
          </div>
          <div className="grid grid-cols-7 gap-1 text-center text-[11px] text-muted">
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
              <div key={d}>{d}</div>
            ))}
          </div>
          <div className="mt-1 grid grid-cols-7 gap-1">
            {cells.map((d) => {
              const dl = all.filter((l) => l.created_date === d);
              const dc = counts(dl);
              return (
                <button
                  key={d}
                  onClick={() => setDay(day === d ? null : d)}
                  className={cx(
                    "min-h-[64px] rounded-md border p-1 text-left text-[11px]",
                    monthKey(d) === curMonth ? "border-line bg-white" : "border-transparent bg-fill/40 text-muted",
                    d === t && "ring-1 ring-sage",
                    day === d && "border-olive ring-1 ring-olive",
                  )}
                >
                  <div className="flex justify-between">
                    <span>{parseYmd(d).getDate()}</span>
                    {dl.length > 0 && <b className="text-olive">{dl.length}</b>}
                  </div>
                  {dl.length > 0 && (
                    <div className="mt-0.5 leading-tight text-muted">
                      {dc.Accepted > 0 && <span className="text-ok">{dc.Accepted} acc </span>}
                      {dc["Not accepted"] > 0 && <span className="text-warn">{dc["Not accepted"]} not </span>}
                      {dc["Call back"] > 0 && <span>{dc["Call back"]} cb </span>}
                      {dc.Closed > 0 && <span className="text-closed">{dc.Closed} won</span>}
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {view === "weekly" &&
        <div className="mb-6">{reportTable(weeks.map((w) => ({ label: `Week of ${fmtDate(w, false)}`, list: all.filter((l) => l.created_date >= w && l.created_date <= addDays(w, 6)) })))}</div>}

      {view === "monthly" &&
        <div className="mb-6">{reportTable(months.map((m) => ({ label: monthLabel(m), list: all.filter((l) => monthKey(l.created_date) === m) })))}</div>}

      {view === "tasks" ? (
        <Section title="Call tasks" count={tasks.length}>
          <LeadList leads={tasks} empty={`No call tasks assigned to ${name}.`} />
        </Section>
      ) : (
        <Section
          title={day ? `Leads on ${fmtDate(day)}` : `Leads · ${period}${cat ? ` · ${CAT_LABEL[cat]}` : ""}`}
          count={shown.length}
          right={<Legend />}
        >
          <LeadList leads={shown} empty="No leads here." />
        </Section>
      )}
    </div>
  );
}
