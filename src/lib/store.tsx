"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { supabase } from "./supabase/client";
import type { Action, Activity, Agent, Lead, Profile, RoleDef } from "./types";
import { usePathname } from "next/navigation";
import { sectionForPath } from "./constants";
import { addDays, ymd } from "./utils";
import { matchesAgent, matchesSearch } from "./logic";

export interface Filters {
  q: string;
  stage: string;
  agent: string;
}

type DialogState =
  | { type: "lead"; id: string | null; defaults?: Partial<Lead> }
  | { type: "log"; id: string; kind?: string }
  | { type: "email"; id: string }
  | { type: "sms"; id: string }
  | null;

interface CRM {
  ready: boolean;
  profile: Profile | null;
  role: Profile["role"] | null;
  isOwner: boolean;
  isManager: boolean; // may open Settings
  canAdd: boolean; // may create leads on the current page
  canEdit: boolean; // may edit leads on the current page
  canExport: boolean;
  canDelete: boolean; // may delete leads on the current page
  roles: RoleDef[];
  roleDef: RoleDef | null;
  section: string | null;
  /** Does the signed-in user have this permission? Owner always does. */
  can: (section: string, action: Action) => boolean;
  /** Has ANY of add / view / edit / delete on a section (page stays reachable) */
  canAccess: (section: string) => boolean;
  /** May see the lead list on the current page */
  canView: boolean;
  reloadRoles: () => Promise<void>;
  leads: Lead[];
  activities: Activity[]; // recent (last 120 days)
  agents: Agent[];
  byId: Map<string, Lead>;
  filters: Filters;
  setFilters: (f: Partial<Filters>) => void;
  applyFilters: (list: Lead[]) => Lead[];
  toast: (msg: string, kind?: "ok" | "error") => void;
  dialog: DialogState;
  openLead: (id: string | null, defaults?: Partial<Lead>) => void;
  openLog: (id: string, kind?: string) => void;
  openEmail: (id: string) => void;
  openSms: (id: string) => void;
  closeDialog: () => void;
  createLead: (data: Partial<Lead>, note?: string) => Promise<{ id: string; duplicate: boolean } | null>;
  updateLead: (id: string, patch: Partial<Lead>, msg?: string) => Promise<boolean>;
  deleteLead: (id: string) => Promise<boolean>;
  logActivity: (leadId: string, kind: string, note?: string, patch?: Partial<Lead>, msg?: string) => Promise<boolean>;
  fetchHistory: (leadId: string) => Promise<Activity[]>;
  addAgent: (name: string, role_label?: Agent["role_label"]) => Promise<void>;
  removeAgent: (id: string) => Promise<void>;
  reload: () => Promise<void>;
  signOut: () => Promise<void>;
}

const Ctx = createContext<CRM | null>(null);

export function useCRM(): CRM {
  const c = useContext(Ctx);
  if (!c) throw new Error("useCRM must be used inside <CRMProvider>");
  return c;
}

async function fetchAll<T>(table: string, build: (q: any) => any, page = 1000): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += page) {
    const { data, error } = await build(supabase().from(table).select("*")).range(from, from + page - 1);
    if (error) throw error;
    out.push(...(data as T[]));
    if (!data || data.length < page) break;
  }
  return out;
}

interface Toast {
  id: number;
  msg: string;
  kind: "ok" | "error";
}

export function CRMProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [activities, setActivities] = useState<Activity[]>([]);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [roles, setRoles] = useState<RoleDef[]>([]);
  const pathname = usePathname();
  const [filters, setFiltersState] = useState<Filters>({ q: "", stage: "", agent: "" });
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [dialog, setDialog] = useState<DialogState>(null);
  const toastId = useRef(0);

  const toast = useCallback((msg: string, kind: "ok" | "error" = "ok") => {
    const id = ++toastId.current;
    setToasts((t) => [...t, { id, msg, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === "error" ? 6000 : 3000);
  }, []);

  const reload = useCallback(async () => {
    const sb = supabase();
    const { data: u } = await sb.auth.getUser();
    if (!u.user) return;
    const since = addDays(ymd(), -120);
    try {
      const [p, a, l, acts, r] = await Promise.all([
        sb.from("profiles").select("*").eq("user_id", u.user.id).maybeSingle(),
        sb.from("agents").select("*").order("name"),
        fetchAll<Lead>("leads", (q) => q.order("created_at", { ascending: false })),
        fetchAll<Activity>("activities", (q) => q.gte("date", since).order("date", { ascending: false })),
        sb.from("roles").select("*").order("name"),
      ]);
      setRoles((r.data as RoleDef[]) || []);
      setProfile((p.data as Profile) || null);
      setAgents((a.data as Agent[]) || []);
      setLeads(l);
      setActivities(acts);
    } catch (e) {
      toast(`Could not load data: ${(e as Error).message}`, "error");
    } finally {
      setReady(true);
    }
  }, [toast]);

  useEffect(() => {
    reload();
    const sb = supabase();
    const ch = sb
      .channel("crm-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "leads" }, (payload) => {
        if (payload.eventType === "DELETE") {
          const id = (payload.old as { id: string }).id;
          setLeads((ls) => ls.filter((x) => x.id !== id));
        } else {
          const row = payload.new as Lead;
          setLeads((ls) => {
            const i = ls.findIndex((x) => x.id === row.id);
            if (i === -1) return [row, ...ls];
            const copy = ls.slice();
            copy[i] = row;
            return copy;
          });
        }
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "activities" }, (payload) => {
        if (payload.eventType === "DELETE") {
          const id = (payload.old as { id: string }).id;
          setActivities((as) => as.filter((x) => x.id !== id));
        } else {
          const row = payload.new as Activity;
          setActivities((as) => (as.some((x) => x.id === row.id) ? as.map((x) => (x.id === row.id ? row : x)) : [row, ...as]));
        }
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "roles" }, () => {
        sb.from("roles").select("*").order("name").then(({ data }) => setRoles((data as RoleDef[]) || []));
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "agents" }, () => {
        sb.from("agents").select("*").order("name").then(({ data }) => setAgents((data as Agent[]) || []));
      })
      .subscribe();
    return () => {
      sb.removeChannel(ch);
    };
  }, [reload]);

  const role = profile?.role ?? null;
  const isOwner = role === "owner";
  const roleDef = roles.find((r) => r.name === role) ?? null;
  const can = useCallback(
    (sec: string, action: Action) => {
      if (role === "owner") return true;
      if (sec === "users") return false; // users & roles: owner only
      const perms = roleDef?.permissions || {};
      // The Leads page is new: roles saved before it existed fall back to the Lead data row
      const p = perms[sec] ?? (sec === "all_leads" ? perms.leads : undefined);
      return !!p?.[action];
    },
    [role, roleDef],
  );
  const canAccess = useCallback(
    (sec: string) => (["add", "view", "edit", "delete"] as Action[]).some((a) => can(sec, a)),
    [can],
  );
  const section = sectionForPath(pathname || "");
  const pageAllows = (action: Action) => !section || section === "users" || can(section, action);
  const isManager = can("settings", "view");
  const canAdd = can("leads", "add") && pageAllows("add");
  const canView = can("leads", "view") && pageAllows("view");
  const canEdit = can("leads", "edit") && pageAllows("edit");
  const canExport = can("export", "view");
  const canDelete = can("leads", "delete") && pageAllows("delete");
  const reloadRoles = useCallback(async () => {
    const { data } = await supabase().from("roles").select("*").order("name");
    setRoles((data as RoleDef[]) || []);
  }, []);

  const byId = useMemo(() => new Map(leads.map((l) => [l.id, l])), [leads]);

  const upsertLocal = (row: Lead) =>
    setLeads((ls) => {
      const i = ls.findIndex((x) => x.id === row.id);
      if (i === -1) return [row, ...ls];
      const copy = ls.slice();
      copy[i] = row;
      return copy;
    });

  const refreshLead = async (id: string) => {
    const { data } = await supabase().from("leads").select("*").eq("id", id).maybeSingle();
    if (data) upsertLocal(data as Lead);
  };

  const createLead: CRM["createLead"] = async (data, note) => {
    if (!can("leads", "add")) {
      toast("You don't have permission to add leads", "error");
      return null;
    }
    const { data: res, error } = await supabase().rpc("create_or_merge_lead", { p: data, p_note: note ?? null });
    if (error) {
      toast(`Could not save: ${error.message}`, "error");
      return null;
    }
    const r = res as { id: string; duplicate: boolean };
    await refreshLead(r.id);
    toast(r.duplicate ? "This lead already exists – added a note to it instead" : "Lead created");
    return r;
  };

  const updateLead: CRM["updateLead"] = async (id, patch, msg) => {
    const prev = byId.get(id);
    if (prev) upsertLocal({ ...prev, ...patch });
    const { data, error } = await supabase().from("leads").update(patch).eq("id", id).select().maybeSingle();
    if (error || !data) {
      if (prev) upsertLocal(prev);
      toast(`Could not save: ${error?.message || "no permission"}`, "error");
      return false;
    }
    upsertLocal(data as Lead);
    if (msg !== "") toast(msg || "Saved");
    return true;
  };

  const deleteLead: CRM["deleteLead"] = async (id) => {
    const { error } = await supabase().from("leads").delete().eq("id", id);
    if (error) {
      toast(`Could not delete: ${error.message}`, "error");
      return false;
    }
    setLeads((ls) => ls.filter((x) => x.id !== id));
    toast("Lead deleted");
    return true;
  };

  const logActivity: CRM["logActivity"] = async (leadId, kind, note, patch, msg) => {
    const { data, error } = await supabase()
      .from("activities")
      .insert({ lead_id: leadId, kind, note: note || null, date: new Date().toISOString() })
      .select()
      .single();
    if (error) {
      toast(`Could not log: ${error.message}`, "error");
      return false;
    }
    setActivities((as) => (as.some((x) => x.id === data.id) ? as : [data as Activity, ...as]));
    if (patch && Object.keys(patch).length) {
      await updateLead(leadId, patch, "");
    } else {
      await refreshLead(leadId);
    }
    toast(msg || `Logged: ${kind}`);
    return true;
  };

  const fetchHistory: CRM["fetchHistory"] = useCallback(async (leadId: string) => {
    const { data } = await supabase().from("activities").select("*").eq("lead_id", leadId).order("date", { ascending: false });
    return (data as Activity[]) || [];
  }, []);

  const addAgent: CRM["addAgent"] = async (name, role_label = "SDR") => {
    const { data, error } = await supabase().from("agents").insert({ name: name.trim(), role_label }).select().single();
    if (error) return toast(`Could not add: ${error.message}`, "error");
    setAgents((a) => [...a, data as Agent].sort((x, y) => x.name.localeCompare(y.name)));
    toast(`${name} added`);
  };

  const removeAgent: CRM["removeAgent"] = async (id) => {
    const { error } = await supabase().from("agents").delete().eq("id", id);
    if (error) return toast(`Could not remove: ${error.message}`, "error");
    setAgents((a) => a.filter((x) => x.id !== id));
    toast("Agent removed");
  };

  const setFilters = (f: Partial<Filters>) => setFiltersState((s) => ({ ...s, ...f }));
  const applyFilters = useCallback(
    (list: Lead[]) =>
      list.filter(
        (l) => matchesSearch(l, filters.q) && (!filters.stage || l.stage === filters.stage) && matchesAgent(l, filters.agent),
      ),
    [filters],
  );

  const signOut = async () => {
    await supabase().auth.signOut();
    window.location.href = "/login";
  };

  const value: CRM = {
    ready,
    profile,
    role,
    isOwner,
    isManager,
    canAdd,
    canEdit,
    canExport,
    canDelete,
    roles,
    roleDef,
    section,
    can,
    canAccess,
    canView,
    reloadRoles,
    leads,
    activities,
    agents,
    byId,
    filters,
    setFilters,
    applyFilters,
    toast,
    dialog,
    openLead: (id, defaults) => setDialog({ type: "lead", id, defaults }),
    openLog: (id, kind) => setDialog({ type: "log", id, kind }),
    openEmail: (id) => setDialog({ type: "email", id }),
    openSms: (id) => setDialog({ type: "sms", id }),
    closeDialog: () => setDialog(null),
    createLead,
    updateLead,
    deleteLead,
    logActivity,
    fetchHistory,
    addAgent,
    removeAgent,
    reload,
    signOut,
  };

  return (
    <Ctx.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-5 z-[100] flex flex-col items-center gap-2 px-4">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto rounded-lg px-4 py-2 text-sm shadow-lg ${
              t.kind === "error" ? "bg-bad text-white" : "bg-olive text-sand"
            }`}
          >
            {t.msg}
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}
