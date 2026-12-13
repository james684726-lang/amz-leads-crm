"use client";

import Link from "next/link";
import { useState } from "react";
import { useCRM } from "@/lib/store";
import { calledTodayIds } from "@/lib/logic";
import { addDays, category, same, startOfMonth, startOfWeek, today } from "@/lib/utils";
import { Bar, PageHeader, Section, StatBox, StatRow } from "@/components/ui";
import type { Agent, Lead } from "@/lib/types";

type P = "Today" | "This week" | "This month";
const CATS = ["Accepted", "Not accepted", "Call back", "Closed", "Normal"] as const;
const CAT_COLOR: Record<string, string> = { Accepted: "#2F9E1F", "Not accepted": "#D99A1E", "Call back": "#7A9A5C", Closed: "#7A5AF8", Normal: "#6F7A69" };

export default function AgentsPage() {
  const { leads, activities, agents, applyFilters, addAgent, removeAgent, can } = useCRM();
  const [period, setPeriod] = useState<P>("Today");
  const [q, setQ] = useState("");
  const [newSdr, setNewSdr] = useState("");
  const ls = applyFilters(leads);
  const t = today();
  const from = period === "Today" ? t : period === "This week" ? startOfWeek() : startOfMonth();
  const inPeriod = ls.filter((l) => l.created_date >= from && l.created_date <= t);
  const perAgent = Object.entries(
    inPeriod.reduce<Record<string, number>>((acc, l) => {
      const k = l.sdr || "No SDR";
      acc[k] = (acc[k] || 0) + 1;
      return acc;
    }, {}),
  ).sort((a, b) => b[1] - a[1]);
  const max = perAgent[0]?.[1] || 0;
  const called = calledTodayIds(activities);
  const visible = agents.filter((a) => !a.hidden);

  const card = (a: Agent) => {
    const brought = ls.filter((l) => same(l.sdr, a.name));
    const mine = (l: Lead) => same(l.sdr, a.name) || same(l.closer, a.name) || same(l.call_task_agent, a.name);
    const tasks = ls.filter((l) => same(l.call_task_agent, a.name));
    const week = addDays(t, -6);
    const stats: [string, number][] = [
      ["Leads brought", brought.length],
      ["Open call tasks", tasks.filter((l) => !called.has(l.id)).length],
      ["Today", brought.filter((l) => l.created_date === t).length],
      ["7 days", brought.filter((l) => l.created_date >= week).length],
      ["Calls today", ls.filter((l) => mine(l) && called.has(l.id)).length],
      ["Meetings", ls.filter((l) => mine(l) && l.meeting_status === "Accepted").length],
      ["Won", ls.filter((l) => mine(l) && l.stage === "Won").length],
    ];
    return (
      <div key={a.id} className="card p-3">
        <div className="mb-2 flex items-center justify-between">
          <div>
            <div className="font-semibold">{a.name}</div>
            <div className="text-xs text-muted">{a.role_label}</div>
          </div>
          <div className="flex gap-1">
            <Link className="btn btn-sm" href={`/agents/${encodeURIComponent(a.name)}`}>Open portal</Link>
            {can("agents", "delete") && a.role_label === "SDR" && (
              <button className="btn btn-sm btn-danger" onClick={() => confirm(`Remove ${a.name} from the agent list? Their leads stay.`) && removeAgent(a.id)}>
                Remove
              </button>
            )}
          </div>
        </div>
        <div className="grid grid-cols-4 gap-1 text-center">
          {stats.map(([k, v]) => (
            <div key={k} className="rounded bg-fill/60 px-1 py-1">
              <div className="text-sm font-semibold">{v}</div>
              <div className="text-[10px] leading-tight text-muted">{k}</div>
            </div>
          ))}
        </div>
      </div>
    );
  };

  const sdrs = visible.filter((a) => a.role_label === "SDR" && a.name.toLowerCase().includes(q.toLowerCase()));

  return (
    <div>
      <PageHeader title="Agents" />
      <div className="card mb-6 p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">Company leads</h2>
          <div className="flex gap-1">
            {(["Today", "This week", "This month"] as P[]).map((p) => (
              <button key={p} className={`chip ${period === p ? "chip-active" : ""}`} onClick={() => setPeriod(p)}>{p}</button>
            ))}
          </div>
        </div>
        <StatRow>
          <StatBox label="Total" value={inPeriod.length} />
          {CATS.map((c) => (
            <StatBox key={c} label={c} color={CAT_COLOR[c]} value={inPeriod.filter((l) => category(l) === c).length} />
          ))}
        </StatRow>
        <div className="space-y-1.5">
          {perAgent.length === 0 && <div className="text-sm text-muted">No leads in this period.</div>}
          {perAgent.map(([name, n]) => (
            <div key={name} className="grid grid-cols-[140px_1fr_40px] items-center gap-2 text-sm">
              <span className="truncate">{name}</span>
              <Bar value={n} max={max} color="#7A9A5C" />
              <span className="text-right font-medium">{n}</span>
            </div>
          ))}
        </div>
      </div>

      <Section title="Owner / CEO">
        <div className="grid gap-3 md:grid-cols-2">{visible.filter((a) => a.role_label === "CEO / Owner").map(card)}</div>
      </Section>
      <Section title="Closers">
        <div className="grid gap-3 md:grid-cols-2">{visible.filter((a) => a.role_label === "Closer").map(card)}</div>
      </Section>
      <Section
        title="SDRs"
        count={visible.filter((a) => a.role_label === "SDR").length}
        right={
          <div className="flex gap-1">
            <input className="input !w-40 !py-1" placeholder="Search SDRs" value={q} onChange={(e) => setQ(e.target.value)} />
            {can("agents", "add") && (
              <form
                className="flex gap-1"
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (newSdr.trim()) {
                    await addAgent(newSdr, "SDR");
                    setNewSdr("");
                  }
                }}
              >
                <input className="input !w-36 !py-1" placeholder="New SDR name" value={newSdr} onChange={(e) => setNewSdr(e.target.value)} />
                <button className="btn btn-sm btn-primary">+ Add SDR</button>
              </form>
            )}
          </div>
        }
      >
        <div className="grid gap-3 md:grid-cols-2">{sdrs.map(card)}</div>
        {sdrs.length === 0 && <div className="text-sm text-muted">No SDRs yet.</div>}
      </Section>
    </div>
  );
}
