"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useCRM } from "@/lib/store";
import { SECTIONS, STAGES, TALLY_FORM_URL, sectionForPath } from "@/lib/constants";
import { todayPending } from "@/lib/logic";
import { addDays, copyText, cx, today } from "@/lib/utils";
import { exportCSV, exportJSON } from "@/lib/export";
import { dialZoomPhone } from "./actions";
import { Dialogs } from "./Dialogs";

interface NavItem {
  href: string;
  label: string;
  count?: number;
}

function useNav(): { group: string; items: NavItem[] }[] {
  const { leads, activities, agents, applyFilters, canAccess } = useCRM();
  return useMemo(() => {
    const ls = applyFilters(leads);
    const t = today();
    const week = addDays(t, 7);
    const stage = (s: string) => ls.filter((l) => l.stage === s).length;
    const team = agents.filter((a) => !a.hidden && (a.role_label === "CEO / Owner" || a.role_label === "Closer"));
    const nav = [
      {
        group: "Daily work",
        items: [
          { href: "/leads", label: "Leads", count: ls.length },
          { href: "/today", label: "Today's calls", count: todayPending(ls, activities).length },
          { href: "/follow-up", label: "Follow up", count: ls.filter((l) => l.next_followup_date && l.next_followup_date <= week).length },
          { href: "/calendar", label: "Calendar" },
          { href: "/final-reports", label: "Final reports", count: ls.filter((l) => l.final_report_date).length },
        ],
      },
      {
        group: "Team",
        items: [
          ...team.map((a) => ({
            href: `/team/${encodeURIComponent(a.name)}`,
            label: `${a.name}'s calls`,
            count: ls.filter((l) => (l.call_task_agent || "").toLowerCase() === a.name.toLowerCase()).length,
          })),
          { href: "/agents", label: "Agents", count: agents.filter((a) => !a.hidden).length },
        ],
      },
      {
        group: "Clients",
        items: [
          { href: "/meetings", label: "Meetings", count: ls.filter((l) => l.meeting_date || l.meeting_status).length },
          { href: "/clients/installment", label: "Installment clients", count: stage("Call back (installment)") },
          { href: "/clients/upselling", label: "Upselling clients", count: stage("Upselling") },
          { href: "/clients/not-attending", label: "Not attending calls", count: stage("Not attending") },
          { href: "/clients/support", label: "Support", count: stage("Support") },
          { href: "/verified", label: "Verified clients", count: ls.filter((l) => l.verification === "Verified").length },
          { href: "/unverified", label: "Unverified clients", count: ls.filter((l) => l.verification === "Unverified").length },
        ],
      },
      {
        group: "Tools",
        items: [
          { href: "/pipeline", label: "Pipeline", count: ls.length },
          { href: "/templates", label: "Email templates" },
          { href: "/settings", label: "Settings & import" },
          { href: "/users", label: "Users & roles" },
        ],
      },
    ];
    return nav
      .map((g) => ({
        ...g,
        items: g.items.filter((it) => {
          const sec = sectionForPath(it.href);
          return !sec || canAccess(sec);
        }),
      }))
      .filter((g) => g.items.length > 0);
  }, [leads, activities, agents, applyFilters, canAccess]);
}

function Filters() {
  const { filters, setFilters, agents } = useCRM();
  return (
    <div className="space-y-2">
      <input
        className="w-full rounded-md border border-white/15 bg-white/10 px-2.5 py-1.5 text-sm text-sand placeholder:text-sand/50 outline-none focus:border-white/40"
        placeholder="Search name, phone, email…"
        value={filters.q}
        onChange={(e) => setFilters({ q: e.target.value })}
      />
      <select
        className="w-full rounded-md border border-white/15 bg-olive-dark px-2 py-1.5 text-sm text-sand outline-none"
        value={filters.stage}
        onChange={(e) => setFilters({ stage: e.target.value })}
      >
        <option value="">All stages</option>
        {STAGES.map((s) => (
          <option key={s}>{s}</option>
        ))}
      </select>
      <select
        className="w-full rounded-md border border-white/15 bg-olive-dark px-2 py-1.5 text-sm text-sand outline-none"
        value={filters.agent}
        onChange={(e) => setFilters({ agent: e.target.value })}
      >
        <option value="">All agents</option>
        {agents.map((a) => (
          <option key={a.id}>{a.name}</option>
        ))}
      </select>
      {(filters.q || filters.stage || filters.agent) && (
        <button className="text-xs text-sand/70 underline" onClick={() => setFilters({ q: "", stage: "", agent: "" })}>
          Clear filters
        </button>
      )}
    </div>
  );
}

function NavList({ onNavigate }: { onNavigate?: () => void }) {
  const nav = useNav();
  const path = usePathname();
  return (
    <nav className="space-y-4">
      {nav.map((g) => (
        <div key={g.group}>
          <div className="mb-1 px-2 text-[11px] font-semibold uppercase tracking-wider text-sand/50">{g.group}</div>
          <ul className="space-y-0.5">
            {g.items.map((it) => {
              const active = path === it.href || (it.href !== "/agents" && path.startsWith(it.href + "/")) || (it.href === "/agents" && path.startsWith("/agents"));
              return (
                <li key={it.href}>
                  <Link
                    href={it.href}
                    onClick={onNavigate}
                    className={cx(
                      "flex items-center justify-between rounded-md px-2 py-1.5 text-sm transition",
                      active ? "bg-sand font-medium text-olive" : "text-sand/90 hover:bg-white/10",
                    )}
                  >
                    <span className="truncate">{it.label}</span>
                    {it.count !== undefined && (
                      <span className={cx("ml-2 rounded-full px-1.5 text-[11px]", active ? "bg-olive/10" : "bg-white/10")}>{it.count}</span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function TopBar({ onMenu }: { onMenu: () => void }) {
  const { openLead, canAdd, canExport, toast, profile, roleDef, signOut } = useCRM();
  const [dial, setDial] = useState("");
  const [busy, setBusy] = useState(false);

  const run = async (fn: () => Promise<number>, label: string) => {
    setBusy(true);
    try {
      const n = await fn();
      toast(`${label}: ${n} leads exported`);
    } catch (e) {
      toast(`Export failed: ${(e as Error).message}`, "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-white">
      <div className="flex flex-wrap items-center gap-2 px-4 py-2.5">
        <button className="btn btn-sm md:hidden" onClick={onMenu} aria-label="Menu">☰ Menu</button>
        <Link href="/today" className="mr-2 flex items-center gap-1.5 text-lg">
          <span className="font-bold text-olive">AMZ</span>
          <span className="font-semibold text-sage">Leads</span>
          <span className="rounded bg-olive px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-sand">CRM</span>
        </Link>
        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          {canAdd && (
            <button className="btn btn-primary btn-sm" onClick={() => openLead(null)}>+ New lead</button>
          )}
          <button
            className="btn btn-sm"
            onClick={async () => toast((await copyText(TALLY_FORM_URL)) ? "SDR form link copied" : TALLY_FORM_URL)}
            title={TALLY_FORM_URL}
          >
            SDR form
          </button>
          {canExport && (
            <>
              <button className="btn btn-sm" disabled={busy} onClick={() => run(exportJSON, "Backup")}>Export all data</button>
              <button className="btn btn-sm" disabled={busy} onClick={() => run(exportCSV, "CSV")}>Export to Excel (CSV)</button>
            </>
          )}
          <form
            className="flex items-center gap-1 rounded-md border border-line bg-card p-0.5"
            onSubmit={(e) => {
              e.preventDefault();
              if (!dialZoomPhone(dial)) toast("Enter a phone number", "error");
            }}
          >
            <input className="w-32 bg-transparent px-2 text-xs outline-none" placeholder="Dial any number" value={dial} onChange={(e) => setDial(e.target.value)} />
            <button className="rounded bg-olive px-2 py-1 text-xs font-medium text-sand">Call with Zoom Phone</button>
          </form>
          <div className="ml-1 flex items-center gap-1 text-xs text-muted">
            <span className="hidden lg:inline">{profile?.full_name || profile?.email}</span>
            <span className="rounded bg-fill px-1.5 py-0.5">{roleDef?.label || profile?.role}</span>
            <button className="link-btn" onClick={signOut}>Sign out</button>
          </div>
        </div>
      </div>
    </header>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const { ready, profile, section, can, canAccess } = useCRM();
  const nav = useNav();
  const router = useRouter();
  const firstPage = nav[0]?.items[0]?.href;
  const noAccess = !!section && !canAccess(section);
  // Landing on a page the role can't use (e.g. /today after sign-in): go to the first allowed page
  useEffect(() => {
    if (ready && profile && noAccess && firstPage) router.replace(firstPage);
  }, [ready, profile, noAccess, firstPage, router]);
  const [menu, setMenu] = useState(false);

  return (
    <div className="min-h-screen">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-60 flex-col overflow-y-auto bg-olive px-3 py-4 md:flex">
        <NavList />
        <div className="mt-5 border-t border-white/10 pt-4">
          <Filters />
        </div>
      </aside>

      <div className="md:pl-60">
        <TopBar onMenu={() => setMenu((m) => !m)} />
        {/* Mobile: sidebar becomes a top menu */}
        {menu && (
          <div className="border-b border-line bg-olive px-3 py-3 md:hidden">
            <NavList onNavigate={() => setMenu(false)} />
          </div>
        )}
        <div className="bg-olive px-3 pb-3 pt-1 md:hidden">
          <Filters />
        </div>
        <main className="mx-auto max-w-6xl px-4 py-5">
          {!ready ? (
            <div className="py-20 text-center text-sm text-muted">Loading…</div>
          ) : !profile ? (
            <div className="card mx-auto max-w-md p-6 text-sm">
              Your account has no CRM profile yet. Ask the owner to invite you from the Users page.
            </div>
          ) : noAccess ? (
            <div className="card mx-auto max-w-md p-6 text-sm">
              Your role doesn&apos;t have access to this page. Ask the owner to change your permissions on the Users &amp; roles page.
            </div>
          ) : section && section !== "users" && !can(section, "view") ? (
            <AddOnly section={section} />
          ) : (
            children
          )}
        </main>
      </div>
      <Dialogs />
    </div>
  );
}

/** Shown when a role may add on a page but not view it: only the add action, no list. */
function AddOnly({ section }: { section: string }) {
  const { openLead, canAdd, can, addAgent } = useCRM();
  const [name, setName] = useState("");
  const label = SECTIONS.find((s) => s.key === section)?.label.replace(/ \(.*\)$/, "") || "Leads";
  const agentAdd = section === "agents" && can("agents", "add");
  return (
    <div className="mx-auto max-w-md">
      <h1 className="mb-4 text-xl font-semibold">{label}</h1>
      <div className="card space-y-3 p-6 text-sm">
        {agentAdd ? (
          <form
            className="flex gap-2"
            onSubmit={async (e) => {
              e.preventDefault();
              if (name.trim()) {
                await addAgent(name, "SDR");
                setName("");
              }
            }}
          >
            <input className="input" placeholder="New SDR name" value={name} onChange={(e) => setName(e.target.value)} />
            <button className="btn btn-primary">+ Add SDR</button>
          </form>
        ) : canAdd ? (
          <button className="btn btn-primary w-full py-2" onClick={() => openLead(null)}>+ Add lead</button>
        ) : (
          <p>Your role has no actions on this page.</p>
        )}
        <p className="text-xs text-muted">Your role can add here but can&apos;t view the list.</p>
      </div>
    </div>
  );
}
