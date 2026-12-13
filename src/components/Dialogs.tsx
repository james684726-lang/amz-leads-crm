"use client";

import { useEffect, useMemo, useState } from "react";
import { useCRM } from "@/lib/store";
import type { Activity, Lead } from "@/lib/types";
import {
  ACTIVITY_KINDS,
  MEETING_STATUSES,
  MEETING_TIMES,
  NEXT_STEPS,
  STAGES,
  TIME_ZONES,
  VERIFICATIONS,
  VERIFICATION_STATUSES,
} from "@/lib/constants";
import { EMAIL_TEMPLATES, SMS_TEMPLATES } from "@/lib/templates";
import { addDays, copyText, e164, fillTemplate, fmtDateTime, monthLabel, today } from "@/lib/utils";
import { api } from "@/lib/api";
import { Field, Modal, Select } from "./ui";

/** Renders whichever dialog is open. Mounted once in the app shell. */
export function Dialogs() {
  const { dialog, closeDialog, byId } = useCRM();
  if (!dialog) return null;
  if (dialog.type === "lead") return <LeadModal key={dialog.id || "new"} id={dialog.id} defaults={dialog.defaults} onClose={closeDialog} />;
  const lead = byId.get(dialog.id);
  if (!lead) return null;
  if (dialog.type === "log") return <LogDialog lead={lead} kind={dialog.kind} onClose={closeDialog} />;
  if (dialog.type === "email") return <EmailDialog lead={lead} onClose={closeDialog} />;
  if (dialog.type === "sms") return <SmsDialog lead={lead} onClose={closeDialog} />;
  return null;
}

/* ============================== Lead form ============================== */

type Form = Record<string, string>;

const NUMBER_FIELDS = ["pending_amount", "paid_amount", "sheet_row", "reports_shown_count"];
const EDITABLE: (keyof Lead)[] = [
  "name", "phone", "email", "company", "stage", "meeting_status", "meeting_date", "meeting_time", "time_zone",
  "month", "sdr", "closer", "call_task_agent", "pending_amount", "paid_amount", "service", "next_followup_date",
  "next_step_type", "final_report_date", "last_report_shown", "verification", "verification_status", "work_started",
  "report_link", "report_notes", "reports_shown_count", "notes", "team_notes", "linkedin", "zillow", "instagram",
  "facebook", "sheet_row", "todo_date", "created_date",
];

function toForm(l: Partial<Lead>): Form {
  const f: Form = {};
  for (const k of EDITABLE) {
    const v = l[k];
    f[k] = v === null || v === undefined ? "" : String(v);
  }
  return f;
}

function fromForm(f: Form): Partial<Lead> {
  const out: Record<string, unknown> = {};
  for (const k of EDITABLE) {
    const v = (f[k] ?? "").trim();
    if (NUMBER_FIELDS.includes(k)) out[k] = v === "" ? (k === "sheet_row" ? null : 0) : Number(v);
    else out[k] = v === "" ? null : v;
  }
  if (!out.stage) out.stage = "New";
  if (!out.created_date) out.created_date = today();
  if (!out.name) out.name = "";
  return out as Partial<Lead>;
}

function LeadModal({ id, defaults, onClose }: { id: string | null; defaults?: Partial<Lead>; onClose: () => void }) {
  const { byId, agents, canAdd, canEdit, canDelete, createLead, updateLead, deleteLead, fetchHistory, logActivity, openLog, openEmail, openSms, profile, roleDef } =
    useCRM();
  const lead = id ? byId.get(id) : undefined;
  const isNew = !id;
  const [form, setForm] = useState<Form>(() =>
    toForm(lead ?? { stage: "New", created_date: today(), sdr: roleDef?.lead_scope === "own" ? profile?.agent_name : null, ...defaults }),
  );
  const [history, setHistory] = useState<Activity[]>([]);
  const [newNote, setNewNote] = useState("");
  const [saving, setSaving] = useState(false);
  const ro = isNew ? !canAdd : !canEdit;

  useEffect(() => {
    if (id) fetchHistory(id).then(setHistory);
  }, [id, fetchHistory, lead?.last_activity_at]);

  const set = (k: string) => (v: string) => setForm((f) => ({ ...f, [k]: v }));
  const inp = (k: string, label: string, type = "text", cls = "") => (
    <Field label={label} className={cls}>
      <input className="input" type={type} value={form[k] ?? ""} disabled={ro} onChange={(e) => set(k)(e.target.value)} list={["sdr", "closer", "call_task_agent"].includes(k) ? "agent-names" : undefined} />
    </Field>
  );
  const sel = (k: string, label: string, options: readonly string[]) => (
    <Field label={label}>
      <Select value={form[k]} onChange={set(k)} options={options} className={ro ? "pointer-events-none opacity-70" : ""} />
    </Field>
  );

  const save = async () => {
    if (!form.name?.trim()) return alert("Please enter the client's name.");
    setSaving(true);
    const data = fromForm(form);
    if (!data.month && data.meeting_date) data.month = monthLabel(data.meeting_date.slice(0, 7));
    if (isNew) {
      const r = await createLead(data);
      setSaving(false);
      if (r) onClose();
    } else {
      const patch: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(data)) if ((lead as unknown as Record<string, unknown>)[k] !== v) patch[k] = v;
      const ok = Object.keys(patch).length ? await updateLead(id!, patch as Partial<Lead>, "Lead saved") : true;
      setSaving(false);
      if (ok) onClose();
    }
  };

  const addNote = async () => {
    if (!newNote.trim() || !id) return;
    if (await logActivity(id, "Note", newNote.trim(), undefined, "Note added")) {
      setNewNote("");
      setHistory(await fetchHistory(id));
    }
  };

  return (
    <Modal
      wide
      title={isNew ? "New lead" : lead?.name || "Lead"}
      onClose={onClose}
      footer={
        <>
          {!isNew && canDelete && (
            <button
              className="btn btn-danger mr-auto"
              onClick={async () => {
                if (confirm(`Delete ${lead?.name}? This removes the lead and its history and cannot be undone.`)) {
                  if (await deleteLead(id!)) onClose();
                }
              }}
            >
              Delete
            </button>
          )}
          {!isNew && (
            <>
              <button className="btn" onClick={() => openSms(id!)}>Text</button>
              <button className="btn" onClick={() => openEmail(id!)}>Email</button>
              {canEdit && <button className="btn" onClick={() => openLog(id!)}>Log activity</button>}
            </>
          )}
          <button className="btn" onClick={onClose}>Close</button>
          {!ro && (
            <button className="btn btn-primary" disabled={saving} onClick={save}>
              {saving ? "Saving…" : isNew ? "Create lead" : "Save"}
            </button>
          )}
        </>
      }
    >
      <datalist id="agent-names">
        {agents.map((a) => (
          <option key={a.id} value={a.name} />
        ))}
      </datalist>

      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Contact</h3>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {inp("name", "Name *")}
        {inp("phone", "Phone", "tel")}
        {inp("email", "Email", "email")}
        {inp("company", "Company")}
        {inp("created_date", "Lead date", "date")}
        {inp("sdr", "SDR (brought the lead)")}
        {inp("closer", "Closer")}
        {inp("call_task_agent", "Call task agent")}
        {inp("service", "Service")}
      </div>

      <h3 className="mb-2 mt-5 text-xs font-semibold uppercase tracking-wide text-muted">Stage &amp; meeting</h3>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {sel("stage", "Stage", STAGES)}
        {sel("meeting_status", "Meeting status", MEETING_STATUSES)}
        {inp("meeting_date", "Meeting date", "date")}
        {sel("meeting_time", "Meeting time", MEETING_TIMES)}
        {sel("time_zone", "Time zone", TIME_ZONES)}
        {inp("month", "Month")}
        {sel("next_step_type", "Next step", NEXT_STEPS)}
        {inp("next_followup_date", "Next follow-up", "date")}
        {inp("todo_date", "On today's calls (date)", "date")}
      </div>

      <h3 className="mb-2 mt-5 text-xs font-semibold uppercase tracking-wide text-muted">Money, reports &amp; verification</h3>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {inp("pending_amount", "Pending $", "number")}
        {inp("paid_amount", "Paid $", "number")}
        {inp("work_started", "Work started", "date")}
        {inp("final_report_date", "Final report date", "date")}
        {inp("last_report_shown", "Last report shown", "date")}
        {inp("reports_shown_count", "Reports shown", "number")}
        {inp("report_link", "Report link")}
        {sel("verification", "Verification", VERIFICATIONS)}
        {sel("verification_status", "Verification status", VERIFICATION_STATUSES)}
      </div>
      <div className="mt-3">
        <Field label="Report notes">
          <textarea className="input min-h-[50px]" disabled={ro} value={form.report_notes} onChange={(e) => set("report_notes")(e.target.value)} />
        </Field>
      </div>

      <h3 className="mb-2 mt-5 text-xs font-semibold uppercase tracking-wide text-muted">Company links</h3>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
        {inp("linkedin", "LinkedIn")}
        {inp("zillow", "Zillow")}
        {inp("instagram", "Instagram")}
        {inp("facebook", "Facebook")}
      </div>

      <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Notes">
          <textarea className="input min-h-[80px]" disabled={ro} value={form.notes} onChange={(e) => set("notes")(e.target.value)} />
        </Field>
        <Field label="Team notes">
          <textarea className="input min-h-[80px]" disabled={ro} value={form.team_notes} onChange={(e) => set("team_notes")(e.target.value)} />
        </Field>
      </div>

      {lead && (
        <>
          <h3 className="mb-2 mt-5 text-xs font-semibold uppercase tracking-wide text-muted">Details</h3>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-1 rounded-md bg-fill/60 p-3 text-xs sm:grid-cols-4">
            <dt className="text-muted">Created</dt>
            <dd>{fmtDateTime(lead.created_at)}</dd>
            <dt className="text-muted">Updated</dt>
            <dd>{fmtDateTime(lead.updated_at)}</dd>
            <dt className="text-muted">Last activity</dt>
            <dd>{lead.last_activity_at ? fmtDateTime(lead.last_activity_at) : "—"}</dd>
            <dt className="text-muted">Sheet row</dt>
            <dd>{lead.sheet_row ?? "—"}</dd>
            <dt className="text-muted">Lead ID</dt>
            <dd className="col-span-3 truncate font-mono">{lead.id}</dd>
          </dl>

          <h3 className="mb-2 mt-5 text-xs font-semibold uppercase tracking-wide text-muted">Activity history</h3>
          {canEdit && (
            <div className="mb-2 flex gap-2">
              <input className="input" placeholder="Add a quick note…" value={newNote} onChange={(e) => setNewNote(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addNote()} />
              <button className="btn" onClick={addNote}>Add</button>
            </div>
          )}
          <ul className="max-h-64 space-y-1.5 overflow-y-auto">
            {history.length === 0 && <li className="text-xs text-muted">No activity yet.</li>}
            {history.map((a) => (
              <li key={a.id} className="rounded-md border border-line bg-white px-3 py-1.5 text-xs">
                <span className="font-medium">{a.kind}</span>
                <span className="text-muted"> · {fmtDateTime(a.date)}{a.user_name ? ` · ${a.user_name}` : ""}</span>
                {a.note && <div className="mt-0.5 whitespace-pre-wrap text-olive/90">{a.note}</div>}
              </li>
            ))}
          </ul>
        </>
      )}
    </Modal>
  );
}

/* ============================== Log dialog ============================== */

const QUICK: [string, number][] = [
  ["Today", 0],
  ["Tomorrow", 1],
  ["2 days", 2],
  ["3 days", 3],
  ["Next week", 7],
  ["2 weeks", 14],
  ["Month", 30],
];

function LogDialog({ lead, kind: initialKind, onClose }: { lead: Lead; kind?: string; onClose: () => void }) {
  const { logActivity } = useCRM();
  const [kind, setKind] = useState(initialKind || "Called – spoke");
  const [note, setNote] = useState("");
  const [stage, setStage] = useState("");
  const [next, setNext] = useState(lead.next_step_type || "");
  const [date, setDate] = useState("");
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true);
    const patch: Partial<Lead> = {};
    if (stage && stage !== lead.stage) patch.stage = stage;
    if (next) patch.next_step_type = next;
    if (date) {
      patch.next_followup_date = date;
      if (date > today()) patch.todo_date = null;
    }
    if (kind === "Final report shown") {
      patch.last_report_shown = today();
      patch.final_report_date = null;
      patch.reports_shown_count = (lead.reports_shown_count || 0) + 1;
    }
    const ok = await logActivity(lead.id, kind, note, patch);
    setBusy(false);
    if (ok) onClose();
  };

  return (
    <Modal
      title={`Log – ${lead.name}`}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={busy} onClick={save}>Save log</button>
        </>
      }
    >
      <div className="space-y-3">
        <Field label="What happened">
          <Select value={kind} onChange={(v) => setKind(v || "Note")} options={ACTIVITY_KINDS} />
        </Field>
        <Field label="Note">
          <textarea className="input min-h-[80px]" autoFocus value={note} onChange={(e) => setNote(e.target.value)} placeholder="What was said, what's next…" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Move to stage">
            <Select value={stage} onChange={setStage} options={STAGES} placeholder={`Keep (${lead.stage})`} />
          </Field>
          <Field label="Next step">
            <Select value={next} onChange={setNext} options={NEXT_STEPS} />
          </Field>
        </div>
        <Field label="Next follow-up">
          <input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <div className="flex flex-wrap gap-1">
          {QUICK.map(([label, d]) => (
            <button key={label} className={`chip ${date === addDays(today(), d) ? "chip-active" : ""}`} onClick={() => setDate(addDays(today(), d))}>
              {label}
            </button>
          ))}
          {date && (
            <button className="chip" onClick={() => setDate("")}>Clear</button>
          )}
        </div>
      </div>
    </Modal>
  );
}

/* ============================== Email dialog ============================== */

function EmailDialog({ lead, onClose }: { lead: Lead; onClose: () => void }) {
  const { logActivity, toast } = useCRM();
  const [tpl, setTpl] = useState(EMAIL_TEMPLATES[0].key);
  const t = EMAIL_TEMPLATES.find((x) => x.key === tpl)!;
  const [to, setTo] = useState(lead.email || "");
  const [subject, setSubject] = useState(fillTemplate(t.subject, lead));
  const [body, setBody] = useState(fillTemplate(t.body, lead));
  const [busy, setBusy] = useState(false);

  const pick = (k: string) => {
    setTpl(k);
    const n = EMAIL_TEMPLATES.find((x) => x.key === k)!;
    setSubject(fillTemplate(n.subject, lead));
    setBody(fillTemplate(n.body, lead));
  };

  const log = (via: string) => logActivity(lead.id, "Emailed", `${subject}${via ? ` (${via})` : ""}`, undefined, "Logged as Emailed");

  const send = async () => {
    if (!to) return toast("Add an email address first", "error");
    setBusy(true);
    try {
      await api("/gmail/send", { method: "POST", body: JSON.stringify({ to, subject, body, lead_id: lead.id }) });
      await log("sent via Gmail");
      toast("Email sent");
      onClose();
    } catch (e) {
      toast(`${(e as Error).message}. Use "Open in Gmail" instead.`, "error");
    } finally {
      setBusy(false);
    }
  };

  const gmail = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(to)}&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  const outlook = `https://outlook.office.com/mail/deeplink/compose?to=${encodeURIComponent(to)}&subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

  return (
    <Modal
      title={`Email – ${lead.name}`}
      onClose={onClose}
      footer={
        <>
          <a className="btn" href={gmail} target="_blank" rel="noreferrer" onClick={() => log("Gmail")}>Open in Gmail</a>
          <a className="btn" href={outlook} target="_blank" rel="noreferrer" onClick={() => log("Outlook")}>Open in Outlook</a>
          <button className="btn btn-primary" disabled={busy} onClick={send}>{busy ? "Sending…" : "Send now"}</button>
        </>
      }
    >
      <div className="space-y-3">
        <Field label="Template">
          <select className="input" value={tpl} onChange={(e) => pick(e.target.value)}>
            {EMAIL_TEMPLATES.map((x) => (
              <option key={x.key} value={x.key}>{x.name}</option>
            ))}
          </select>
        </Field>
        <Field label="To">
          <input className="input" value={to} onChange={(e) => setTo(e.target.value)} />
        </Field>
        <Field label="Subject">
          <input className="input" value={subject} onChange={(e) => setSubject(e.target.value)} />
        </Field>
        <Field label="Message">
          <textarea className="input min-h-[200px]" value={body} onChange={(e) => setBody(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}

/* ============================== SMS dialog ============================== */

function SmsDialog({ lead, onClose }: { lead: Lead; onClose: () => void }) {
  const { logActivity, toast, fetchHistory } = useCRM();
  const [tpl, setTpl] = useState(SMS_TEMPLATES[0].key);
  const [msg, setMsg] = useState(fillTemplate(SMS_TEMPLATES[0].body, lead));
  const [history, setHistory] = useState<Activity[]>([]);
  useEffect(() => {
    fetchHistory(lead.id).then((h) => setHistory(h.filter((a) => a.kind === "Texted")));
  }, [lead.id, fetchHistory]);
  const segments = useMemo(() => Math.max(1, Math.ceil(msg.length / 160)), [msg]);
  const number = e164(lead.phone);

  return (
    <Modal
      title={`Text – ${lead.name}`}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={async () => toast((await copyText(msg)) ? "Message copied" : "Could not copy", "ok")}>Copy message</button>
          <a className={`btn ${number ? "" : "pointer-events-none opacity-50"}`} href={`sms:${number}?&body=${encodeURIComponent(msg)}`}>
            Open in messages app
          </a>
          <button
            className="btn btn-primary"
            onClick={async () => {
              if (await logActivity(lead.id, "Texted", msg, undefined, "Saved to text history")) onClose();
            }}
          >
            Mark as texted
          </button>
        </>
      }
    >
      <div className="space-y-3">
        <div className="text-xs text-muted">To: {lead.phone || "no phone number"}</div>
        <Field label="Template">
          <select
            className="input"
            value={tpl}
            onChange={(e) => {
              setTpl(e.target.value);
              setMsg(fillTemplate(SMS_TEMPLATES.find((x) => x.key === e.target.value)!.body, lead));
            }}
          >
            {SMS_TEMPLATES.map((x) => (
              <option key={x.key} value={x.key}>{x.name}</option>
            ))}
          </select>
        </Field>
        <Field label="Message">
          <textarea className="input min-h-[110px]" value={msg} onChange={(e) => setMsg(e.target.value)} />
        </Field>
        <div className="text-right text-xs text-muted">
          {msg.length} characters · {segments} SMS
        </div>
        <div>
          <div className="label">Text history</div>
          {history.length === 0 ? (
            <div className="text-xs text-muted">No texts yet.</div>
          ) : (
            <ul className="max-h-40 space-y-1 overflow-y-auto">
              {history.map((h) => (
                <li key={h.id} className="rounded border border-line bg-white px-2 py-1 text-xs">
                  <span className="text-muted">{fmtDateTime(h.date)} · </span>
                  {h.note}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </Modal>
  );
}
