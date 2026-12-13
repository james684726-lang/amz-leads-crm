"use client";
import { supabase } from "./supabase/client";
import { ACTIVITY_KINDS, MEETING_STATUSES, STAGES } from "./constants";
import { today } from "./utils";

const LEAD_COLUMNS = [
  "name", "phone", "email", "company", "stage", "meeting_status", "meeting_date", "meeting_time", "time_zone", "month",
  "sdr", "closer", "call_task_agent", "pending_amount", "paid_amount", "service", "next_followup_date", "next_step_type",
  "final_report_date", "last_report_shown", "verification", "verification_status", "work_started", "report_link",
  "report_notes", "reports_shown_count", "notes", "team_notes", "linkedin", "zillow", "instagram", "facebook",
  "sheet_row", "todo_date", "created_date",
];
const DATE_COLUMNS = ["meeting_date", "next_followup_date", "final_report_date", "last_report_shown", "work_started", "todo_date", "created_date"];
const NUM_COLUMNS = ["pending_amount", "paid_amount", "reports_shown_count", "sheet_row"];
const ALIASES: Record<string, string> = {
  client_name: "name", full_name: "name", client: "name", phone_number: "phone", mobile: "phone", email_address: "email",
  status: "stage", meeting: "meeting_status", date: "created_date", lead_date: "created_date", created: "created_date",
  created_at: "created_date", pending: "pending_amount", paid: "paid_amount", next_follow_up: "next_followup_date",
  followup_date: "next_followup_date", next_followup: "next_followup_date", next_step: "next_step_type", timezone: "time_zone",
  call_task: "call_task_agent", assigned_to: "call_task_agent", row: "sheet_row",
};

const snake = (k: string) => k.replace(/([a-z0-9])([A-Z])/g, "$1_$2").replace(/[\s-]+/g, "_").toLowerCase();
const pick = (opts: readonly string[], v: unknown) => {
  const s = String(v ?? "").trim().toLowerCase();
  return opts.find((o) => o.toLowerCase() === s) ?? null;
};
const asDate = (v: unknown) => {
  if (!v) return null;
  const s = String(v);
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
};
const digits10 = (s: unknown) => String(s ?? "").replace(/\D/g, "").slice(-10);

function normalizeLead(raw: Record<string, unknown>) {
  const src: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw)) {
    const key = snake(k);
    src[ALIASES[key] || key] = v;
  }
  const out: Record<string, unknown> = {};
  for (const c of LEAD_COLUMNS) {
    let v = src[c];
    if (v === "" || v === undefined) v = null;
    if (v !== null && DATE_COLUMNS.includes(c)) v = asDate(v);
    if (v !== null && NUM_COLUMNS.includes(c)) {
      const n = Number(String(v).replace(/[^0-9.-]/g, ""));
      v = isNaN(n) ? null : c === "sheet_row" || c === "reports_shown_count" ? Math.round(n) : n;
    }
    if (v !== null && typeof v === "object") v = JSON.stringify(v);
    out[c] = v;
  }
  out.stage = pick(STAGES, out.stage) || "New";
  out.meeting_status = pick(MEETING_STATUSES, out.meeting_status);
  out.name = String(out.name || "Unnamed lead");
  out.created_date = out.created_date || today();
  out.pending_amount = out.pending_amount ?? 0;
  out.paid_amount = out.paid_amount ?? 0;
  out.reports_shown_count = out.reports_shown_count ?? 0;
  return { oldId: String(src.id ?? ""), lead: out, activities: Array.isArray(src.activities) ? src.activities : [] };
}

export interface ImportResult {
  leads: number;
  skipped: number;
  activities: number;
}

/** Imports a JSON backup: { leads: [...], activities: [...] } or a plain array of leads. Duplicates are skipped. */
export async function importBackup(json: unknown, onProgress: (msg: string) => void): Promise<ImportResult> {
  const obj = json as Record<string, unknown>;
  const rawLeads = (Array.isArray(json) ? json : (obj.leads as unknown[]) || (obj.clients as unknown[]) || []) as Record<string, unknown>[];
  const rawActs = (!Array.isArray(json) && Array.isArray(obj.activities) ? obj.activities : []) as Record<string, unknown>[];
  if (!rawLeads.length) throw new Error("No leads found in this file");

  const sb = supabase();
  onProgress("Checking for duplicates…");
  const seenEmail = new Set<string>();
  const seenPhone = new Set<string>();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sb.from("leads").select("email_lower, phone_digits").range(from, from + 999);
    if (error) throw error;
    for (const r of data || []) {
      if (r.email_lower) seenEmail.add(r.email_lower);
      if (r.phone_digits && r.phone_digits.length >= 7) seenPhone.add(r.phone_digits);
    }
    if (!data || data.length < 1000) break;
  }

  const toInsert: { oldId: string; lead: Record<string, unknown>; acts: unknown[] }[] = [];
  let skipped = 0;
  for (const r of rawLeads) {
    const n = normalizeLead(r);
    const em = String(n.lead.email || "").trim().toLowerCase();
    const ph = digits10(n.lead.phone);
    if ((em && seenEmail.has(em)) || (ph.length >= 7 && seenPhone.has(ph))) {
      skipped++;
      continue;
    }
    if (em) seenEmail.add(em);
    if (ph.length >= 7) seenPhone.add(ph);
    toInsert.push({ oldId: n.oldId, lead: n.lead, acts: n.activities });
  }

  const idMap = new Map<string, string>();
  const nested: Record<string, unknown>[] = [];
  for (let i = 0; i < toInsert.length; i += 200) {
    const chunk = toInsert.slice(i, i + 200);
    const { data, error } = await sb.from("leads").insert(chunk.map((c) => c.lead)).select("id");
    if (error) throw new Error(`Lead import failed at row ${i + 1}: ${error.message}`);
    (data || []).forEach((row, j) => {
      const c = chunk[j];
      if (c.oldId) idMap.set(c.oldId, row.id);
      for (const a of c.acts as Record<string, unknown>[]) nested.push({ ...a, lead_id: row.id, __mapped: true });
    });
    onProgress(`Imported ${Math.min(i + 200, toInsert.length)} of ${toInsert.length} leads…`);
  }

  const acts = [...rawActs, ...nested]
    .map((a) => {
      const src: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(a)) src[snake(k)] = v;
      const leadId = src.__mapped ? String(src.lead_id) : idMap.get(String(src.lead_id ?? src.leadid ?? ""));
      if (!leadId) return null;
      const d = src.date || src.created_at;
      return {
        lead_id: leadId,
        kind: pick(ACTIVITY_KINDS, src.kind ?? src.type) || "Note",
        note: src.note ? String(src.note) : src.kind && !pick(ACTIVITY_KINDS, src.kind) ? String(src.kind) : null,
        date: d && !isNaN(new Date(String(d)).getTime()) ? new Date(String(d)).toISOString() : new Date().toISOString(),
        user_name: src.user_name ? String(src.user_name) : src.user ? String(src.user) : "Import",
      };
    })
    .filter(Boolean) as Record<string, unknown>[];

  for (let i = 0; i < acts.length; i += 500) {
    const { error } = await sb.from("activities").insert(acts.slice(i, i + 500));
    if (error) throw new Error(`Activity import failed: ${error.message}`);
    onProgress(`Imported ${Math.min(i + 500, acts.length)} of ${acts.length} activities…`);
  }

  return { leads: toInsert.length, skipped, activities: acts.length };
}
