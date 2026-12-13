"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useCRM } from "@/lib/store";
import { api } from "@/lib/api";
import { CALENDAR_ACCOUNT } from "@/lib/constants";
import { cx, fmtDate, ymd } from "@/lib/utils";
import { dialZoomPhone } from "@/components/actions";
import { PageHeader, Section } from "@/components/ui";

interface Guest {
  email: string;
  name?: string;
  response: "accepted" | "tentative" | "declined" | "needsAction";
}
interface CalEvent {
  id: string;
  summary: string;
  start: string;
  end: string;
  allDay: boolean;
  htmlLink: string;
  joinUrl: string | null;
  guests: Guest[];
}
interface CalResponse {
  connected: boolean;
  account?: string;
  events: CalEvent[];
  synced?: number;
}

const RESP: Record<Guest["response"], [string, string]> = {
  accepted: ["accepted", "text-ok"],
  tentative: ["maybe", "text-warn"],
  declined: ["declined", "text-bad"],
  needsAction: ["no reply", "text-muted"],
};

export default function CalendarPage() {
  const { leads, openLead, openLog, openEmail, toast, canAdd, isManager } = useCRM();
  const [data, setData] = useState<CalResponse | null>(null);
  const [error, setError] = useState("");
  const [now, setNow] = useState(Date.now());

  const load = useCallback(async () => {
    try {
      const r = await api<CalResponse>("/calendar/events?days=14");
      setData(r);
      setError("");
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    load();
    const a = setInterval(load, 2 * 60 * 1000); // refresh every 2 minutes
    const b = setInterval(() => setNow(Date.now()), 30 * 1000);
    return () => {
      clearInterval(a);
      clearInterval(b);
    };
  }, [load]);

  const byEmail = useMemo(() => {
    const m = new Map<string, (typeof leads)[number]>();
    for (const l of leads) if (l.email) m.set(l.email.trim().toLowerCase(), l);
    return m;
  }, [leads]);

  const groups = useMemo(() => {
    const g = new Map<string, CalEvent[]>();
    for (const ev of data?.events || []) {
      const d = ev.allDay ? ev.start.slice(0, 10) : ymd(new Date(ev.start));
      g.set(d, [...(g.get(d) || []), ev]);
    }
    return Array.from(g.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [data]);

  const gcal = (ev: CalEvent) => `${ev.htmlLink}${ev.htmlLink.includes("?") ? "&" : "?"}authuser=${encodeURIComponent(data?.account || CALENDAR_ACCOUNT)}`;

  if (data && !data.connected) {
    return (
      <div>
        <PageHeader title="Calendar" />
        <div className="card p-6 text-sm">
          Google Calendar is not connected yet.{" "}
          {isManager ? (
            <Link className="underline" href="/settings">Connect it in Settings</Link>
          ) : (
            "Ask the owner to connect it in Settings."
          )}
        </div>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="Calendar"
        sub={`Google Calendar · next 14 days${data?.account ? ` · ${data.account}` : ""} · refreshes every 2 minutes`}
        right={<button className="btn btn-sm" onClick={() => load().then(() => toast("Calendar refreshed"))}>Refresh</button>}
      />
      {error && <div className="card mb-4 border-bad/30 p-3 text-sm text-bad">{error}</div>}
      {!data && !error && <div className="text-sm text-muted">Loading meetings…</div>}
      {data && groups.length === 0 && <div className="card p-6 text-center text-sm text-muted">No meetings in the next 14 days.</div>}
      {groups.map(([day, events]) => (
        <Section key={day} title={day === ymd() ? `Today · ${fmtDate(day)}` : fmtDate(day)} count={events.length}>
          <div className="space-y-2">
            {events.map((ev) => {
              const live = !ev.allDay && new Date(ev.start).getTime() <= now && now < new Date(ev.end).getTime();
              const guests = ev.guests;
              return (
                <div key={ev.id} className={cx("card p-3", live && "border-ok ring-1 ring-ok")}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      {live && <span className="mr-2 rounded bg-ok px-1.5 py-0.5 text-[10px] font-semibold uppercase text-white">Happening now</span>}
                      <span className="font-semibold">{ev.summary || "(no title)"}</span>
                      <span className="ml-2 text-xs text-muted">
                        {ev.allDay
                          ? "All day"
                          : `${new Date(ev.start).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })} – ${new Date(ev.end).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZoneName: "short" })}`}
                      </span>
                    </div>
                    <div className="flex gap-1">
                      {ev.joinUrl && <a className="btn btn-sm btn-primary" href={ev.joinUrl} target="_blank" rel="noreferrer">Join meeting</a>}
                      <a className="btn btn-sm" href={gcal(ev)} target="_blank" rel="noreferrer">Open in Google Calendar</a>
                    </div>
                  </div>
                  {guests.length > 0 && (
                    <ul className="mt-2 divide-y divide-line rounded-md border border-line bg-white">
                      {guests.map((g) => {
                        const lead = byEmail.get(g.email.toLowerCase());
                        const [label, cls] = RESP[g.response] || RESP.needsAction;
                        return (
                          <li key={g.email} className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 text-sm">
                            <div className="min-w-0">
                              <span className="font-medium">{lead?.name || g.name || g.email}</span>
                              <span className="ml-2 text-xs text-muted">{g.email}</span>
                              <span className={cx("ml-2 text-xs", cls)}>· {label}</span>
                              {lead && <span className="ml-2 text-xs text-muted">· client · {lead.stage}</span>}
                            </div>
                            <div className="flex gap-0.5">
                              {lead ? (
                                <>
                                  <button className="link-btn" onClick={() => (dialZoomPhone(lead.phone) ? openLog(lead.id, "Called – spoke") : toast("No phone number", "error"))}>Call</button>
                                  <button className="link-btn" onClick={() => openEmail(lead.id)}>Email</button>
                                  <button className="link-btn" onClick={() => openLead(lead.id)}>Open client</button>
                                </>
                              ) : (
                                canAdd && (
                                  <button
                                    className="link-btn"
                                    onClick={() =>
                                      openLead(null, {
                                        name: g.name || g.email.split("@")[0],
                                        email: g.email,
                                        stage: "Meeting set",
                                        meeting_date: day,
                                        meeting_time: ev.allDay ? null : new Date(ev.start).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "America/New_York" }),
                                        time_zone: "Eastern",
                                      })
                                    }
                                  >
                                    + Add as client
                                  </button>
                                )
                              )}
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>
        </Section>
      ))}
    </div>
  );
}
