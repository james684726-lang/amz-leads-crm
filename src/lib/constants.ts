export const STAGES = [
  "New",
  "Contacted",
  "Meeting set",
  "Proposal sent",
  "Call back (installment)",
  "Verification issues",
  "Not attending",
  "Upselling",
  "Support",
  "Won",
  "Lost",
] as const;

export const MEETING_STATUSES = ["Accepted", "Not accepted", "Declined", "Closed"] as const;
export const TIME_ZONES = ["Pacific", "Mountain", "Central", "Eastern"] as const;
export const NEXT_STEPS = ["Call", "Email", "Meeting", "Call back"] as const;
export const VERIFICATIONS = ["Verified", "Unverified"] as const;
export const VERIFICATION_STATUSES = [
  "Active",
  "Hold",
  "Access Removed",
  "Pending Video Verification",
  "Duplicate",
] as const;

export const ACTIVITY_KINDS = [
  "Called – spoke",
  "Called – no answer",
  "Left voicemail",
  "Emailed",
  "Texted",
  "Got a reply",
  "Meeting held",
  "Sent proposal",
  "Final report shown",
  "Note",
] as const;

export const CALL_KINDS = ["Called – spoke", "Called – no answer", "Left voicemail"];

export const STATUS_COLORS: Record<string, string> = {
  Accepted: "#2F9E1F",
  "Not accepted": "#D99A1E",
  Declined: "#C0392B",
  Closed: "#7A5AF8",
};

export const TALLY_FORM_URL = process.env.NEXT_PUBLIC_TALLY_FORM_URL || "https://tally.so/r/jeBGVx";
export const CALENDAR_ACCOUNT = process.env.NEXT_PUBLIC_CALENDAR_ACCOUNT || "discoverymeetingcall@gmail.com";
export const INTERNAL_DOMAIN = process.env.NEXT_PUBLIC_INTERNAL_DOMAIN || "theamzleads.com";

/** Meeting times offered on the SDR form: 7:00 AM – 9:00 PM in 30-minute steps */
export const MEETING_TIMES: string[] = (() => {
  const out: string[] = [];
  for (let m = 7 * 60; m <= 21 * 60; m += 30) {
    const h = Math.floor(m / 60);
    const mm = m % 60;
    const h12 = ((h + 11) % 12) + 1;
    out.push(`${h12}:${mm === 0 ? "00" : "30"} ${h < 12 ? "AM" : "PM"}`);
  }
  return out;
})();

/** Pages that list one stage */
export const STAGE_PAGES: Record<string, { title: string; stage: string }> = {
  installment: { title: "Installment clients", stage: "Call back (installment)" },
  upselling: { title: "Upselling clients", stage: "Upselling" },
  "not-attending": { title: "Not attending calls", stage: "Not attending" },
  support: { title: "Support", stage: "Support" },
};

/* ------------------------- permission sections ------------------------- */

export interface SectionDef {
  key: string;
  label: string;
  group: string;
  actions: ("add" | "view" | "edit" | "delete")[];
  help?: string;
}

export const SECTIONS: SectionDef[] = [
  { key: "leads", label: "Lead data (all pages)", group: "Data", actions: ["add", "view", "edit", "delete"], help: "Enforced by the database. Add = create leads, View = see leads, Edit = change & log calls, Delete = remove leads." },
  { key: "all_leads", label: "Leads (all leads list)", group: "Daily work", actions: ["add", "view", "edit", "delete"], help: "Add only = the person sees just an “+ Add lead” button here." },
  { key: "today", label: "Today's calls", group: "Daily work", actions: ["add", "view", "edit", "delete"] },
  { key: "follow_up", label: "Follow up", group: "Daily work", actions: ["add", "view", "edit", "delete"] },
  { key: "calendar", label: "Calendar", group: "Daily work", actions: ["add", "view", "edit", "delete"] },
  { key: "final_reports", label: "Final reports", group: "Daily work", actions: ["add", "view", "edit", "delete"] },
  { key: "team_calls", label: "Team call tabs", group: "Team", actions: ["add", "view", "edit", "delete"] },
  { key: "agents", label: "Agents", group: "Team", actions: ["add", "view", "edit", "delete"], help: "Add = add SDRs, Delete = remove SDRs (enforced by the database)." },
  { key: "meetings", label: "Meetings", group: "Clients", actions: ["add", "view", "edit", "delete"] },
  { key: "installment", label: "Installment clients", group: "Clients", actions: ["add", "view", "edit", "delete"] },
  { key: "upselling", label: "Upselling clients", group: "Clients", actions: ["add", "view", "edit", "delete"] },
  { key: "not_attending", label: "Not attending calls", group: "Clients", actions: ["add", "view", "edit", "delete"] },
  { key: "support", label: "Support", group: "Clients", actions: ["add", "view", "edit", "delete"] },
  { key: "verified", label: "Verified clients", group: "Clients", actions: ["add", "view", "edit", "delete"] },
  { key: "unverified", label: "Unverified clients", group: "Clients", actions: ["add", "view", "edit", "delete"] },
  { key: "pipeline", label: "Pipeline", group: "Tools", actions: ["add", "view", "edit", "delete"] },
  { key: "templates", label: "Email templates", group: "Tools", actions: ["view"] },
  { key: "export", label: "Export (JSON / CSV)", group: "Tools", actions: ["view"], help: "Shows the Export buttons." },
  { key: "settings", label: "Settings & import", group: "Tools", actions: ["view", "edit"] },
];

/** Which permission section a URL belongs to */
export function sectionForPath(path: string): string | null {
  const map: [string, string][] = [
    ["/leads", "all_leads"],
    ["/today", "today"],
    ["/follow-up", "follow_up"],
    ["/calendar", "calendar"],
    ["/final-reports", "final_reports"],
    ["/team/", "team_calls"],
    ["/agents", "agents"],
    ["/meetings", "meetings"],
    ["/clients/installment", "installment"],
    ["/clients/upselling", "upselling"],
    ["/clients/not-attending", "not_attending"],
    ["/clients/support", "support"],
    ["/verified", "verified"],
    ["/unverified", "unverified"],
    ["/pipeline", "pipeline"],
    ["/templates", "templates"],
    ["/settings", "settings"],
    ["/users", "users"],
  ];
  return map.find(([p]) => path === p || path.startsWith(p.endsWith("/") ? p : p + "/"))?.[1] ?? null;
}
