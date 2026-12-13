import type { Lead } from "./types";

/* ------------------------------ dates ------------------------------ */

const pad = (n: number) => String(n).padStart(2, "0");

/** Local date as YYYY-MM-DD */
export function ymd(d: Date = new Date()): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
export function today(): string {
  return ymd();
}
export function addDays(base: string | Date, days: number): string {
  const d = typeof base === "string" ? parseYmd(base) : new Date(base);
  d.setDate(d.getDate() + days);
  return ymd(d);
}
export function parseYmd(s: string): Date {
  const [y, m, d] = s.slice(0, 10).split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}
export function startOfWeek(d = new Date()): string {
  const x = new Date(d);
  const day = (x.getDay() + 6) % 7; // Monday = 0
  x.setDate(x.getDate() - day);
  return ymd(x);
}
export function startOfMonth(d = new Date()): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-01`;
}
export function monthKey(s: string): string {
  return s.slice(0, 7);
}
export function monthLabel(key: string): string {
  const [y, m] = key.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString("en-US", { month: "long", year: "numeric" });
}
export function fmtDate(s: string | null | undefined, withWeekday = true): string {
  if (!s) return "";
  const d = parseYmd(s);
  return d.toLocaleDateString("en-US", {
    ...(withWeekday ? { weekday: "short" } : {}),
    day: "numeric",
    month: "short",
  }).replace(",", "");
}
export function fmtDateTime(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}
export function isToday(s: string | null | undefined) {
  return !!s && s.slice(0, 10) === today();
}
export function isPastDay(s: string | null | undefined) {
  return !!s && s.slice(0, 10) < today();
}
export function isoIsToday(iso: string | null | undefined) {
  return !!iso && ymd(new Date(iso)) === today();
}

/* ------------------------------ phone ------------------------------ */

export function digits(s: string | null | undefined): string {
  return (s || "").replace(/\D/g, "");
}
/** +1XXXXXXXXXX for US numbers, otherwise +digits */
export function e164(phone: string | null | undefined): string {
  const d = digits(phone);
  if (d.length === 10) return `+1${d}`;
  if (d.length === 11 && d.startsWith("1")) return `+${d}`;
  return d ? `+${d}` : "";
}
export function prettyPhone(phone: string | null | undefined): string {
  const d = digits(phone);
  const ten = d.length === 11 && d.startsWith("1") ? d.slice(1) : d;
  if (ten.length === 10) return `+1 (${ten.slice(0, 3)}) ${ten.slice(3, 6)}-${ten.slice(6)}`;
  return phone || "";
}

/* ------------------------------ misc ------------------------------ */

export function money(n: number | null | undefined): string {
  return "$" + (Number(n) || 0).toLocaleString("en-US", { maximumFractionDigits: 0 });
}
export function firstName(name: string | null | undefined) {
  return (name || "").trim().split(/\s+/)[0] || "there";
}
export function same(a: string | null | undefined, b: string | null | undefined) {
  return (a || "").trim().toLowerCase() === (b || "").trim().toLowerCase() && !!(a || "").trim();
}
export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(" ");
}

export function fillTemplate(text: string, lead: Partial<Lead>, extra: Record<string, string> = {}) {
  const date = lead.meeting_date
    ? `${fmtDate(lead.meeting_date)}${lead.meeting_time ? " at " + lead.meeting_time : ""}${lead.time_zone ? " " + lead.time_zone : ""}`
    : "";
  return text
    .replace(/\{first\}/g, firstName(lead.name))
    .replace(/\{company\}/g, lead.company || "your company")
    .replace(/\{date\}/g, extra.date || date || "our scheduled time")
    .replace(/\{name\}/g, lead.name || "");
}

/** Lead "category" used on the Agents pages */
export function category(l: Lead): "Accepted" | "Not accepted" | "Call back" | "Closed" | "Normal" {
  if (l.stage === "Won" || l.meeting_status === "Closed") return "Closed";
  if (l.meeting_status === "Accepted") return "Accepted";
  if (l.meeting_status === "Not accepted") return "Not accepted";
  if (l.next_step_type === "Call back" || l.stage === "Call back (installment)") return "Call back";
  return "Normal";
}

export function download(filename: string, content: string, type: string) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  }
}
