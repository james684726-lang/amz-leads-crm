"use client";

import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { useCRM } from "@/lib/store";
import { supabase } from "@/lib/supabase/client";
import { api } from "@/lib/api";
import { SECTIONS } from "@/lib/constants";
import type { Action, Profile, RoleDef } from "@/lib/types";
import { cx } from "@/lib/utils";
import { PageHeader } from "@/components/ui";

const ACTIONS: Action[] = ["add", "view", "edit", "delete"];

function randomPassword() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$%";
  const a = new Uint32Array(14);
  crypto.getRandomValues(a);
  return Array.from(a, (n) => chars[n % chars.length]).join("");
}

export default function UsersPage() {
  const { isOwner } = useCRM();
  const [tab, setTab] = useState<"users" | "roles">("users");
  if (!isOwner) return <div className="card p-6 text-sm">Only the owner can manage users and roles.</div>;
  return (
    <div>
      <PageHeader
        title="Users & roles"
        sub="Add people, choose their role, and decide what each role can view, edit and delete"
        right={
          <div className="flex overflow-hidden rounded-md border border-line">
            <button className={cx("px-3 py-1 text-sm", tab === "users" ? "bg-olive text-sand" : "bg-card")} onClick={() => setTab("users")}>Users</button>
            <button className={cx("px-3 py-1 text-sm", tab === "roles" ? "bg-olive text-sand" : "bg-card")} onClick={() => setTab("roles")}>Roles &amp; permissions</button>
          </div>
        }
      />
      {tab === "users" ? <UsersTab /> : <RolesTab />}
    </div>
  );
}

/* =============================== Users =============================== */

function UsersTab() {
  const { agents, toast, profile, roles } = useCRM();
  const [users, setUsers] = useState<Profile[]>([]);
  const [mode, setMode] = useState<"password" | "invite">("password");
  const [form, setForm] = useState({ email: "", full_name: "", role: "agent", agent_name: "", password: "" });
  const [showPw, setShowPw] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const { data } = await supabase().from("profiles").select("*").order("created_at");
    setUsers((data as Profile[]) || []);
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const roleLabel = (n: string) => roles.find((r) => r.name === n)?.label || n;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === "password" && form.password.length < 8) return toast("Password must be at least 8 characters", "error");
    setBusy(true);
    try {
      if (mode === "password") {
        await api("/users/create", { method: "POST", body: JSON.stringify(form) });
        toast(`Account created for ${form.email} – they can sign in now`);
      } else {
        const { password: _pw, ...rest } = form;
        await api("/users/invite", { method: "POST", body: JSON.stringify(rest) });
        toast(`Invite sent to ${form.email}`);
      }
      setForm({ email: "", full_name: "", role: form.role, agent_name: "", password: "" });
      setTimeout(load, 600);
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };

  const update = async (u: Profile, patch: Partial<Profile>) => {
    const { error } = await supabase().from("profiles").update(patch).eq("user_id", u.user_id);
    if (error) return toast(error.message, "error");
    toast("User updated");
    load();
  };

  const resetPassword = async (u: Profile) => {
    const pw = prompt(`New password for ${u.email} (at least 8 characters):`, randomPassword());
    if (!pw) return;
    if (pw.length < 8) return toast("Password must be at least 8 characters", "error");
    try {
      await api(`/users/${u.user_id}/password`, { method: "POST", body: JSON.stringify({ password: pw }) });
      toast(`Password changed for ${u.email}`);
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  const remove = async (u: Profile) => {
    if (!confirm(`Remove ${u.email}? They will no longer be able to sign in. Their leads stay.`)) return;
    try {
      await api(`/users/${u.user_id}`, { method: "DELETE" });
      toast("User removed");
      load();
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  return (
    <>
      <form onSubmit={submit} className="card mb-6 p-4">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <h2 className="mr-2 font-semibold">Add a user</h2>
          <button type="button" className={cx("chip", mode === "password" && "chip-active")} onClick={() => setMode("password")}>
            Create with password (no email verification)
          </button>
          <button type="button" className={cx("chip", mode === "invite" && "chip-active")} onClick={() => setMode("invite")}>
            Send email invite
          </button>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <label>
            <span className="label">Email</span>
            <input className="input" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </label>
          <label>
            <span className="label">Full name</span>
            <input className="input" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} />
          </label>
          <label>
            <span className="label">Role</span>
            <select className="input" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
              {roles.map((r) => (
                <option key={r.name} value={r.name}>{r.label}</option>
              ))}
            </select>
          </label>
          <label>
            <span className="label">Agent name (needed for “only their own leads” roles)</span>
            <input className="input" list="agent-list" value={form.agent_name} onChange={(e) => setForm({ ...form, agent_name: e.target.value })} />
          </label>
          {mode === "password" && (
            <label className="sm:col-span-2">
              <span className="label">Password</span>
              <div className="flex gap-1">
                <input
                  className="input"
                  type={showPw ? "text" : "password"}
                  autoComplete="new-password"
                  required
                  minLength={8}
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                />
                <button type="button" className="btn btn-sm" onClick={() => setForm({ ...form, password: randomPassword() })}>Generate</button>
                <button type="button" className="btn btn-sm" onClick={() => setShowPw((s) => !s)}>{showPw ? "Hide" : "Show"}</button>
              </div>
            </label>
          )}
        </div>
        <datalist id="agent-list">
          {agents.map((a) => (
            <option key={a.id} value={a.name} />
          ))}
        </datalist>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-muted">
            {mode === "password"
              ? "The account is ready immediately – share the email and password with the person. No confirmation email is sent."
              : "They get an email with a link to choose their own password."}
          </p>
          <button className="btn btn-primary" disabled={busy}>
            {busy ? "Saving…" : mode === "password" ? "Create account" : "Send invite"}
          </button>
        </div>
      </form>

      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-fill/60 text-xs text-muted">
            <tr>
              <th className="px-3 py-2 text-left">User</th>
              <th className="px-3 py-2 text-left">Role</th>
              <th className="px-3 py-2 text-left">Agent name</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.user_id} className="border-t border-line">
                <td className="px-3 py-2">
                  <div className="font-medium">{u.full_name}</div>
                  <div className="text-xs text-muted">{u.email}</div>
                </td>
                <td className="px-3 py-2">
                  {u.user_id === profile?.user_id ? (
                    <span className="text-xs">{roleLabel(u.role)} (you)</span>
                  ) : (
                    <select className="input !w-auto !py-1" value={u.role} onChange={(e) => update(u, { role: e.target.value })}>
                      {roles.map((r) => (
                        <option key={r.name} value={r.name}>{r.label}</option>
                      ))}
                    </select>
                  )}
                </td>
                <td className="px-3 py-2">
                  <input
                    className="input !w-40 !py-1"
                    list="agent-list"
                    defaultValue={u.agent_name || ""}
                    onBlur={(e) => e.target.value !== (u.agent_name || "") && update(u, { agent_name: e.target.value || null })}
                  />
                </td>
                <td className="whitespace-nowrap px-3 py-2 text-right">
                  <button className="btn btn-sm mr-1" onClick={() => resetPassword(u)}>Set password</button>
                  {u.user_id !== profile?.user_id && (
                    <button className="btn btn-sm btn-danger" onClick={() => remove(u)}>Remove</button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

/* =============================== Roles =============================== */

function RolesTab() {
  const { roles, reloadRoles, toast } = useCRM();
  const [selected, setSelected] = useState<string>("agent");
  const [draft, setDraft] = useState<RoleDef | null>(null);
  const [newLabel, setNewLabel] = useState("");
  const [copyFrom, setCopyFrom] = useState("agent");
  const [saving, setSaving] = useState(false);

  const role = roles.find((r) => r.name === selected) || null;
  useEffect(() => {
    setDraft(role ? JSON.parse(JSON.stringify(role)) : null);
  }, [role]);

  const locked = draft?.name === "owner";
  const dirty = useMemo(() => JSON.stringify(draft) !== JSON.stringify(role), [draft, role]);
  const groups = useMemo(() => Array.from(new Set(SECTIONS.map((s) => s.group))), []);

  const get = (sec: string, a: Action) => (locked ? true : !!draft?.permissions?.[sec]?.[a]);
  // Every checkbox is independent: ticking one never changes another.
  const set = (sec: string, a: Action, v: boolean) => {
    if (!draft || locked) return;
    setDraft({ ...draft, permissions: { ...draft.permissions, [sec]: { ...(draft.permissions[sec] || {}), [a]: v } } });
  };
  const setColumn = (a: Action, v: boolean) => {
    if (!draft || locked) return;
    const perms = { ...draft.permissions };
    for (const s of SECTIONS) if (s.actions.includes(a)) perms[s.key] = { ...(perms[s.key] || {}), [a]: v };
    setDraft({ ...draft, permissions: perms });
  };

  const save = async () => {
    if (!draft) return;
    setSaving(true);
    const { error } = await supabase()
      .from("roles")
      .update({ label: draft.label, lead_scope: draft.lead_scope, permissions: draft.permissions })
      .eq("name", draft.name);
    setSaving(false);
    if (error) return toast(error.message, "error");
    await reloadRoles();
    toast(`Role “${draft.label}” saved`);
  };

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    const label = newLabel.trim();
    if (!label) return;
    const name = label.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
    if (!name || roles.some((r) => r.name === name)) return toast("A role with that name already exists", "error");
    const base = roles.find((r) => r.name === copyFrom);
    const { error } = await supabase()
      .from("roles")
      .insert({ name, label, lead_scope: base?.lead_scope || "own", permissions: base?.permissions || {}, is_system: false });
    if (error) return toast(error.message, "error");
    await reloadRoles();
    setNewLabel("");
    setSelected(name);
    toast(`Role “${label}” created`);
  };

  const remove = async () => {
    if (!draft || draft.is_system) return;
    if (!confirm(`Delete the role “${draft.label}”? Users who still have it must be moved to another role first.`)) return;
    const { error } = await supabase().from("roles").delete().eq("name", draft.name);
    if (error) return toast(error.code === "23503" ? "Some users still have this role – change their role first" : error.message, "error");
    await reloadRoles();
    setSelected("agent");
    toast("Role deleted");
  };

  return (
    <div className="grid gap-4 md:grid-cols-[220px_1fr]">
      <div className="space-y-3">
        <div className="card overflow-hidden">
          {roles.map((r) => (
            <button
              key={r.name}
              onClick={() => setSelected(r.name)}
              className={cx("block w-full border-b border-line px-3 py-2 text-left text-sm last:border-b-0", selected === r.name ? "bg-olive text-sand" : "hover:bg-fill")}
            >
              <div className="font-medium">{r.label}</div>
              <div className={cx("text-[11px]", selected === r.name ? "text-sand/70" : "text-muted")}>
                {r.name === "owner" ? "Full access (locked)" : r.lead_scope === "all" ? "All leads" : "Only their own leads"}
                {!r.is_system && " · custom"}
              </div>
            </button>
          ))}
        </div>
        <form onSubmit={create} className="card space-y-2 p-3">
          <div className="text-sm font-semibold">New role</div>
          <input className="input" placeholder="e.g. Team lead" value={newLabel} onChange={(e) => setNewLabel(e.target.value)} />
          <label className="block">
            <span className="label">Start from</span>
            <select className="input" value={copyFrom} onChange={(e) => setCopyFrom(e.target.value)}>
              {roles.filter((r) => r.name !== "owner").map((r) => (
                <option key={r.name} value={r.name}>{r.label}</option>
              ))}
            </select>
          </label>
          <button className="btn btn-primary w-full">+ Create role</button>
        </form>
      </div>

      {draft && (
        <div className="card p-4">
          <div className="mb-4 flex flex-wrap items-end gap-3">
            <label className="min-w-[200px] flex-1">
              <span className="label">Role name</span>
              <input className="input" disabled={locked} value={draft.label} onChange={(e) => setDraft({ ...draft, label: e.target.value })} />
            </label>
            <div>
              <span className="label">Which leads can they see?</span>
              <div className="flex overflow-hidden rounded-md border border-line">
                {(["all", "own"] as const).map((s) => (
                  <button
                    key={s}
                    disabled={locked}
                    onClick={() => setDraft({ ...draft, lead_scope: s })}
                    className={cx("px-3 py-1.5 text-sm", (locked ? "all" : draft.lead_scope) === s ? "bg-olive text-sand" : "bg-card hover:bg-fill")}
                  >
                    {s === "all" ? "All leads" : "Only their own"}
                  </button>
                ))}
              </div>
            </div>
          </div>
          {!locked && draft.lead_scope === "own" && (
            <p className="mb-3 rounded bg-fill/60 px-3 py-2 text-xs text-muted">
              “Only their own” = leads where the person’s agent name is the SDR, Closer or Call task agent, plus leads they created. Set the agent name on the Users tab.
            </p>
          )}
          {locked && <p className="mb-3 rounded bg-fill/60 px-3 py-2 text-xs text-muted">The owner always has full access. Only the owner can manage users and roles.</p>}

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-xs text-muted">
                  <th className="py-2 text-left">Section</th>
                  {ACTIONS.map((a) => (
                    <th key={a} className="w-24 py-2 text-center capitalize">
                      <div>{a}</div>
                      {!locked && (
                        <div className="mt-0.5 space-x-1 font-normal">
                          <button className="underline" onClick={() => setColumn(a, true)}>all</button>
                          <button className="underline" onClick={() => setColumn(a, false)}>none</button>
                        </div>
                      )}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {groups.map((g) => (
                  <Fragment key={g}>
                    <tr>
                      <td colSpan={5} className="pt-3 text-[11px] font-semibold uppercase tracking-wide text-muted">{g}</td>
                    </tr>
                    {SECTIONS.filter((s) => s.group === g).map((s) => (
                      <tr key={s.key} className="border-t border-line">
                        <td className="py-1.5 pr-2">
                          <div>{s.label}</div>
                          {s.help && <div className="text-[11px] text-muted">{s.help}</div>}
                        </td>
                        {ACTIONS.map((a) => (
                          <td key={a} className="text-center">
                            {s.actions.includes(a) ? (
                              <input
                                type="checkbox"
                                className="h-4 w-4 accent-[#3D4D39]"
                                disabled={locked}
                                checked={get(s.key, a)}
                                onChange={(e) => set(s.key, a, e.target.checked)}
                              />
                            ) : (
                              <span className="text-muted/50">–</span>
                            )}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>

          {!locked && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
              {!draft.is_system ? (
                <button className="btn btn-danger" onClick={remove}>Delete role</button>
              ) : (
                <span className="text-xs text-muted">Built-in role – can be edited, not deleted.</span>
              )}
              <div className="flex gap-2">
                <button className="btn" disabled={!dirty} onClick={() => setDraft(role ? JSON.parse(JSON.stringify(role)) : null)}>Undo changes</button>
                <button className="btn btn-primary" disabled={!dirty || saving} onClick={save}>{saving ? "Saving…" : "Save permissions"}</button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
