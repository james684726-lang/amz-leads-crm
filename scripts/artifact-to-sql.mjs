// Convert the "AMZ Leads CRM" artifact backup (Export all data → amz-leads-backup-YYYY-MM-DD.json)
// into SQL for the live Supabase CRM. Run the produced files in Supabase → SQL Editor, in order.
//
//   node scripts/artifact-to-sql.mjs "C:\path\to\amz-leads-backup-2026-12-14.json"
//
// Safe to run more than once: a lead is skipped when the database already has one with the
// same email, or the same last 10 phone digits. Every artifact activity becomes an activities row.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";

const src = process.argv[2];
if (!src) {
  console.error('Usage: node scripts/artifact-to-sql.mjs "<backup.json>"');
  process.exit(1);
}
const raw = JSON.parse(readFileSync(src, "utf8").replace(/^\uFEFF/, ""));
const leads = Array.isArray(raw) ? raw : raw.leads;
if (!Array.isArray(leads)) throw new Error("No leads array found in the file");

const STAGES = ["New", "Contacted", "Meeting set", "Proposal sent", "Call back (installment)", "Verification issues",
  "Not attending", "Upselling", "Support", "Won", "Lost"];
const KINDS = ["Called – spoke", "Called – no answer", "Left voicemail", "Emailed", "Texted", "Got a reply",
  "Meeting held", "Sent proposal", "Final report shown", "Note"];
const MEET = ["Accepted", "Not accepted", "Declined", "Closed"];

const s = (v) => (v === null || v === undefined ? "" : String(v).trim());
const q = (v) => (s(v) === "" ? "null" : `'${s(v).replace(/'/g, "''")}'`);
const date = (v) => {
  const m = s(v).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `'${m[0]}'::date`;
  const u = s(v).match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  return u ? `'${u[3]}-${u[1].padStart(2, "0")}-${u[2].padStart(2, "0")}'::date` : "null";
};
const num = (v) => {
  const n = Number(s(v).replace(/[$,\s]/g, ""));
  return Number.isFinite(n) && n > 0 ? n.toFixed(2) : "0";
};
const int = (v) => (/^\d+$/.test(s(v)) ? s(v) : "null");
const https = (v) => (/^https:\/\//i.test(s(v)) ? q(v) : "null");
const digits = (v) => s(v).replace(/\D/g, "").slice(-10);

// Artifact fields with no column of their own: kept in notes so nothing is lost
const EXTRA = [["Phone check", "check"], ["Times in list", "times"], ["Initial report", "initDate"], ["Final report", "monthly"],
  ["Reporting month", "repMonth"], ["Home address", "home"], ["Office address", "office"], ["Flyer shared", "flyerShared"],
  ["Documents", "docs"], ["Requirements", "req"], ["Flyer link", "flyerLink"], ["Initial report link", "initLink"],
  ["Google Calendar event", "calEvent"]];

const seenEmail = new Set();
const seenPhone = new Set();
const seenName = new Set();
let skippedInFile = 0;
const blocks = [];

for (const l of leads) {
  if (!l || !s(l.name)) continue;
  const email = s(l.email).toLowerCase();
  const ph = digits(l.phone);
  const nameKey = !email && ph.length < 7 ? s(l.name).toLowerCase() : "";
  if ((email && seenEmail.has(email)) || (ph.length >= 7 && seenPhone.has(ph)) || (nameKey && seenName.has(nameKey))) {
    skippedInFile++;
    continue;
  }
  if (email) seenEmail.add(email);
  if (ph.length >= 7) seenPhone.add(ph);
  if (nameKey) seenName.add(nameKey);

  let stage = s(l.stage) === "Negotiating" ? "Proposal sent" : s(l.stage);
  if (!STAGES.includes(stage)) stage = "New";
  const meeting = MEET.includes(s(l.mtg)) ? s(l.mtg) : "";
  const extra = EXTRA.filter(([, k]) => s(l[k]) && s(l[k]) !== "No Required").map(([label, k]) => `${label}: ${s(l[k])}`);
  // "Work started" is a date column; non-date text goes to notes instead
  const started = date(l.started);
  if (s(l.started) && started === "null") extra.push(`Work started: ${s(l.started)}`);
  const notes = [s(l.notes), extra.length ? `[Imported from artifact] ${extra.join(" · ")}` : ""].filter(Boolean).join("\n");
  const agent = s(l.agent) === "Lajpal" ? "Leo" : s(l.agent);

  const cols = {
    name: q(l.name), phone: q(l.phone), email: q(l.email), company: q(l.company), stage: q(stage),
    meeting_status: q(meeting), meeting_date: date(l.mtgDate), meeting_time: q(l.mtgTime), time_zone: q(l.tz), month: q(l.month),
    sdr: q(l.sdr), closer: q(l.closer), call_task_agent: q(agent),
    pending_amount: num(l.value), paid_amount: num(l.paid), service: q(l.service),
    next_followup_date: date(l.next), next_step_type: q(l.type),
    final_report_date: date(l.frdate), last_report_shown: date(l.frLast),
    verification: q(l.ver), verification_status: q(l.vstatus), work_started: started,
    report_link: https(l.monthlyLink), notes: q(notes), team_notes: q(l.vnotes),
    linkedin: https(l.li), zillow: https(l.zi), instagram: https(l.ig), facebook: https(l.fb),
    sheet_row: int(l.row), todo_date: date(l.todo),
    created_date: date(l.created) === "null" ? "current_date" : date(l.created),
  };
  const names = Object.keys(cols).join(", ");
  const values = Object.values(cols).join(", ");
  const dup = [
    email ? `email_lower = ${q(email)}` : "",
    ph.length >= 7 ? `phone_digits = '${ph}'` : "",
  ].filter(Boolean);
  // No email or phone: match on the exact name instead, so a re-run never doubles it
  if (!dup.length) dup.push(`lower(btrim(name)) = ${q(s(l.name).toLowerCase())} and coalesce(email_lower, '') = '' and coalesce(phone_digits, '') = ''`);
  const where = dup.length ? `where not exists (select 1 from public.leads where ${dup.join(" or ")})` : "";

  const acts = (Array.isArray(l.log) ? l.log : [])
    .filter((a) => a && date(a.d) !== "null")
    .map((a) => `(${date(a.d)}, ${q(KINDS.includes(s(a.k)) ? s(a.k) : "Note")}, ${q(KINDS.includes(s(a.k)) ? a.n : [a.k, a.n].filter(Boolean).join(": "))})`);

  blocks.push(
    acts.length
      ? `with ins as (insert into public.leads (${names}) select ${values} ${where} returning id)
insert into public.activities (lead_id, date, kind, note, user_name)
select ins.id, (v.d + time '12:00') at time zone 'UTC', v.k, v.n, 'Imported' from ins cross join (values ${acts.join(", ")}) as v(d, k, n);`
      : `insert into public.leads (${names}) select ${values} ${where};`,
  );
}

const outDir = join(dirname(src), "amz-import-sql");
mkdirSync(outDir, { recursive: true });
const PER_FILE = 250;
const files = [];
for (let i = 0; i < blocks.length; i += PER_FILE) {
  const n = files.length + 1;
  const file = join(outDir, `import-${String(n).padStart(2, "0")}.sql`);
  writeFileSync(file, `-- AMZ artifact import, part ${n}. Safe to re-run (duplicates are skipped).\nbegin;\n${blocks.slice(i, i + PER_FILE).join("\n")}\ncommit;\n`);
  files.push(file);
}
console.log(`Leads in backup: ${leads.length}`);
console.log(`To import: ${blocks.length} (skipped ${skippedInFile} repeated inside the file)`);
console.log(`Wrote ${files.length} SQL file(s) to ${outDir}`);
