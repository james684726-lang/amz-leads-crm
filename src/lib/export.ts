"use client";
import { supabase } from "./supabase/client";
import type { Lead } from "./types";
import { download, ymd } from "./utils";

async function all(table: string) {
  const out: unknown[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase().from(table).select("*").range(from, from + 999);
    if (error) throw error;
    out.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  return out;
}

export async function exportJSON() {
  const [leads, activities, agents] = await Promise.all([all("leads"), all("activities"), all("agents")]);
  const payload = { app: "AMZ Leads CRM", exported_at: new Date().toISOString(), leads, activities, agents };
  download(`amz-leads-backup-${ymd()}.json`, JSON.stringify(payload, null, 2), "application/json");
  return (leads as unknown[]).length;
}

const CSV_COLUMNS: (keyof Lead)[] = [
  "name", "phone", "email", "company", "stage", "meeting_status", "meeting_date", "meeting_time", "time_zone", "month",
  "sdr", "closer", "call_task_agent", "pending_amount", "paid_amount", "service", "next_followup_date", "next_step_type",
  "final_report_date", "last_report_shown", "verification", "verification_status", "work_started", "report_link",
  "report_notes", "notes", "team_notes", "last_note", "linkedin", "zillow", "instagram", "facebook", "sheet_row",
  "created_date", "updated_at", "id",
];

function cell(v: unknown) {
  if (v === null || v === undefined) return "";
  const s = String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export async function exportCSV() {
  const leads = (await all("leads")) as Lead[];
  const lines = [CSV_COLUMNS.join(","), ...leads.map((l) => CSV_COLUMNS.map((c) => cell(l[c])).join(","))];
  // UTF-8 BOM so Excel opens accents/emoji correctly
  download(`amz-leads-${ymd()}.csv`, "﻿" + lines.join("\r\n"), "text/csv;charset=utf-8");
  return leads.length;
}
