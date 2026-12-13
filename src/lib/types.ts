export type Role = string; // "owner" or the name of a row in the roles table

export type Action = "add" | "view" | "edit" | "delete";

export interface RoleDef {
  name: string;
  label: string;
  lead_scope: "all" | "own";
  permissions: Record<string, Partial<Record<Action, boolean>>>;
  is_system: boolean;
}

export type MeetingStatus = "Accepted" | "Not accepted" | "Declined" | "Closed";

export interface Lead {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  company: string | null;
  stage: string;
  meeting_status: MeetingStatus | null;
  meeting_date: string | null;
  meeting_time: string | null;
  time_zone: string | null;
  month: string | null;
  sdr: string | null;
  closer: string | null;
  call_task_agent: string | null;
  pending_amount: number | null;
  paid_amount: number | null;
  service: string | null;
  next_followup_date: string | null;
  next_step_type: string | null;
  final_report_date: string | null;
  last_report_shown: string | null;
  verification: string | null;
  verification_status: string | null;
  work_started: string | null;
  report_link: string | null;
  report_notes: string | null;
  reports_shown_count: number | null;
  notes: string | null;
  team_notes: string | null;
  linkedin: string | null;
  zillow: string | null;
  instagram: string | null;
  facebook: string | null;
  sheet_row: number | null;
  todo_date: string | null;
  dismissed_date: string | null;
  last_note: string | null;
  last_activity_at: string | null;
  created_date: string;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface Activity {
  id: string;
  lead_id: string;
  date: string;
  kind: string;
  note: string | null;
  user_id: string | null;
  user_name: string | null;
}

export interface Agent {
  id: string;
  name: string;
  role_label: "CEO / Owner" | "Closer" | "SDR";
  hidden: boolean;
}

export interface Profile {
  user_id: string;
  full_name: string | null;
  email: string | null;
  role: Role;
  agent_name: string | null;
}
