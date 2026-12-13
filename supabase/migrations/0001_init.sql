-- =====================================================================
--  AMZ Leads CRM - database schema, security (RLS) and seed data
--  Run this whole file once in Supabase -> SQL Editor -> New query -> Run
--  It is safe to run again: it only creates what is missing.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- 1. Tables
-- ---------------------------------------------------------------------

create table if not exists public.profiles (
  user_id     uuid primary key references auth.users(id) on delete cascade,
  full_name   text,
  email       text,
  role        text not null default 'agent'
              check (role in ('owner','admin','agent','export')),
  agent_name  text,
  created_at  timestamptz not null default now()
);

create table if not exists public.agents (
  id          uuid primary key default gen_random_uuid(),
  name        text not null unique,
  role_label  text not null default 'SDR'
              check (role_label in ('CEO / Owner','Closer','SDR')),
  hidden      boolean not null default false,
  created_at  timestamptz not null default now()
);

create table if not exists public.leads (
  id                   uuid primary key default gen_random_uuid(),
  name                 text not null default '',
  phone                text,
  email                text,
  company              text,
  stage                text not null default 'New' check (stage in (
                         'New','Contacted','Meeting set','Proposal sent',
                         'Call back (installment)','Verification issues',
                         'Not attending','Upselling','Support','Won','Lost')),
  meeting_status       text check (meeting_status in ('Accepted','Not accepted','Declined','Closed')),
  meeting_date         date,
  meeting_time         text,              -- e.g. "12:00 PM"
  time_zone            text,              -- Pacific / Mountain / Central / Eastern
  month                text,              -- e.g. "December 2026"
  sdr                  text,              -- who brought the lead
  closer               text,
  call_task_agent      text,              -- "Assign to..."
  pending_amount       numeric(12,2) not null default 0,
  paid_amount          numeric(12,2) not null default 0,
  service              text,
  next_followup_date   date,
  next_step_type       text,              -- Call / Email / Meeting / Call back
  final_report_date    date,
  last_report_shown    date,
  verification         text,              -- Verified / Unverified
  verification_status  text,              -- Active / Hold / Access Removed / Pending Video Verification / Duplicate
  work_started         date,
  report_link          text,
  report_notes         text,
  reports_shown_count  integer not null default 0,
  notes                text,
  team_notes           text,
  linkedin             text,
  zillow               text,
  instagram            text,
  facebook             text,
  sheet_row            integer,
  todo_date            date,              -- added to "Today's calls"
  dismissed_date       date,              -- removed from today's list on this day
  last_note            text,              -- filled automatically from activities
  last_activity_at     timestamptz,
  created_date         date not null default current_date,  -- lead date (editable)
  created_by           uuid references auth.users(id) on delete set null default auth.uid(),
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  -- helper columns for duplicate detection
  phone_digits         text generated always as (right(regexp_replace(coalesce(phone,''), '\D', '', 'g'), 10)) stored,
  email_lower          text generated always as (lower(btrim(coalesce(email,'')))) stored
);

create index if not exists leads_phone_digits_idx on public.leads (phone_digits);
create index if not exists leads_email_lower_idx  on public.leads (email_lower);
create index if not exists leads_stage_idx        on public.leads (stage);
create index if not exists leads_sdr_idx          on public.leads (lower(sdr));
create index if not exists leads_closer_idx       on public.leads (lower(closer));
create index if not exists leads_cta_idx          on public.leads (lower(call_task_agent));

create table if not exists public.activities (
  id         uuid primary key default gen_random_uuid(),
  lead_id    uuid not null references public.leads(id) on delete cascade,
  date       timestamptz not null default now(),
  kind       text not null default 'Note' check (kind in (
               'Called – spoke','Called – no answer','Left voicemail','Emailed',
               'Texted','Got a reply','Meeting held','Sent proposal',
               'Final report shown','Note')),
  note       text,
  user_id    uuid references auth.users(id) on delete set null default auth.uid(),
  user_name  text,
  created_at timestamptz not null default now()
);
create index if not exists activities_lead_idx on public.activities (lead_id, date desc);
create index if not exists activities_date_idx on public.activities (date desc);

-- Google OAuth tokens (Calendar + Gmail). Only the server (service role) can read this.
create table if not exists public.google_tokens (
  id             text primary key default 'default',
  account_email  text,
  refresh_token  text,
  access_token   text,
  expires_at     timestamptz,
  updated_at     timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 2. Helper functions
-- ---------------------------------------------------------------------

create or replace function public.crm_role()
returns text language sql stable security definer set search_path = public as $$
  select role from public.profiles where user_id = auth.uid()
$$;

create or replace function public.crm_agent_name()
returns text language sql stable security definer set search_path = public as $$
  select lower(btrim(coalesce(agent_name, ''))) from public.profiles where user_id = auth.uid()
$$;

-- Can the current user see a lead with these values?
create or replace function public.crm_can_see(p_sdr text, p_closer text, p_cta text, p_created_by uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select case
    when public.crm_role() in ('owner','admin','export') then true
    when public.crm_role() = 'agent' then
      p_created_by = auth.uid()
      or (public.crm_agent_name() <> '' and public.crm_agent_name() in (
            lower(btrim(coalesce(p_sdr,''))),
            lower(btrim(coalesce(p_closer,''))),
            lower(btrim(coalesce(p_cta,'')))))
    else false
  end
$$;

-- updated_at
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists leads_touch on public.leads;
create trigger leads_touch before update on public.leads
  for each row execute function public.touch_updated_at();

-- Keep "last note" on the lead in sync with the newest activity
create or replace function public.activity_to_lead()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.leads
     set last_note = coalesce(nullif(btrim(new.note), ''), new.kind),
         last_activity_at = new.date
   where id = new.lead_id
     and (last_activity_at is null or last_activity_at <= new.date);
  return new;
end $$;

drop trigger if exists activities_to_lead on public.activities;
create trigger activities_to_lead after insert on public.activities
  for each row execute function public.activity_to_lead();

-- Fill user_name on activities
create or replace function public.activity_user_name()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.user_name is null and new.user_id is not null then
    select coalesce(nullif(full_name,''), email) into new.user_name
      from public.profiles where user_id = new.user_id;
  end if;
  return new;
end $$;

drop trigger if exists activities_user_name on public.activities;
create trigger activities_user_name before insert on public.activities
  for each row execute function public.activity_user_name();

-- Create a profile for every new login.
-- The very first user becomes the owner. Everyone else gets the role chosen
-- on the Users page (sent with the invite); "owner" can never be self-assigned.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_role text := coalesce(new.raw_user_meta_data->>'role', 'agent');
begin
  if not exists (select 1 from public.profiles where role = 'owner') then
    v_role := 'owner';
  elsif v_role not in ('admin','agent','export') then
    v_role := 'agent';
  end if;

  insert into public.profiles (user_id, email, full_name, role, agent_name)
  values (new.id, new.email,
          coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)),
          v_role,
          nullif(new.raw_user_meta_data->>'agent_name', ''))
  on conflict (user_id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Make sure users who already existed before this script also get a profile
insert into public.profiles (user_id, email, full_name, role)
select u.id, u.email, split_part(u.email, '@', 1), 'agent'
from auth.users u
where not exists (select 1 from public.profiles p where p.user_id = u.id);

-- If nobody is owner yet, the earliest user becomes the owner
update public.profiles set role = 'owner'
where not exists (select 1 from public.profiles where role = 'owner')
  and user_id = (select u.id from auth.users u order by u.created_at limit 1);

-- ---------------------------------------------------------------------
-- 3. Create a lead or merge into an existing one (no duplicates)
--    Matches on email OR last 10 digits of the phone.
--    Used by the app, the Google Calendar sync and the Tally webhook.
-- ---------------------------------------------------------------------
create or replace function public.create_or_merge_lead(p jsonb, p_note text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_email  text := lower(btrim(coalesce(p->>'email','')));
  v_phone  text := right(regexp_replace(coalesce(p->>'phone',''), '\D', '', 'g'), 10);
  v_id     uuid;
  v_actor  uuid := auth.uid();
  v_msg    text;
begin
  if not (coalesce(auth.role(),'') = 'service_role'
          or public.crm_role() in ('owner','admin','agent')) then
    raise exception 'not allowed';
  end if;

  select id into v_id from public.leads
   where (v_email <> '' and email_lower = v_email)
      or (length(v_phone) >= 7 and phone_digits = v_phone)
   order by created_at
   limit 1;

  if v_id is not null then
    v_msg := coalesce(p_note, 'Duplicate submission received')
          || coalesce(' · ' || nullif(p->>'name',''), '')
          || coalesce(' · ' || nullif(p->>'phone',''), '')
          || coalesce(' · ' || nullif(p->>'email',''), '')
          || coalesce(' · SDR: ' || nullif(p->>'sdr',''), '')
          || coalesce(' · ' || nullif(p->>'notes',''), '');
    insert into public.activities (lead_id, kind, note, user_id)
    values (v_id, 'Note', v_msg, v_actor);
    return jsonb_build_object('id', v_id, 'duplicate', true);
  end if;

  insert into public.leads (
    name, phone, email, company, stage, meeting_status, meeting_date, meeting_time,
    time_zone, month, sdr, closer, call_task_agent, pending_amount, paid_amount, service,
    next_followup_date, next_step_type, final_report_date, verification, verification_status,
    notes, team_notes, linkedin, zillow, instagram, facebook, sheet_row, todo_date,
    created_date, created_by)
  values (
    coalesce(nullif(btrim(p->>'name'),''), 'Unnamed lead'),
    nullif(btrim(p->>'phone'),''),
    nullif(btrim(p->>'email'),''),
    nullif(btrim(p->>'company'),''),
    coalesce(nullif(p->>'stage',''), 'New'),
    nullif(p->>'meeting_status',''),
    nullif(p->>'meeting_date','')::date,
    nullif(p->>'meeting_time',''),
    nullif(p->>'time_zone',''),
    nullif(p->>'month',''),
    nullif(btrim(p->>'sdr'),''),
    nullif(btrim(p->>'closer'),''),
    nullif(btrim(p->>'call_task_agent'),''),
    coalesce(nullif(p->>'pending_amount','')::numeric, 0),
    coalesce(nullif(p->>'paid_amount','')::numeric, 0),
    nullif(p->>'service',''),
    nullif(p->>'next_followup_date','')::date,
    nullif(p->>'next_step_type',''),
    nullif(p->>'final_report_date','')::date,
    nullif(p->>'verification',''),
    nullif(p->>'verification_status',''),
    nullif(p->>'notes',''),
    nullif(p->>'team_notes',''),
    nullif(p->>'linkedin',''),
    nullif(p->>'zillow',''),
    nullif(p->>'instagram',''),
    nullif(p->>'facebook',''),
    nullif(p->>'sheet_row','')::integer,
    nullif(p->>'todo_date','')::date,
    coalesce(nullif(p->>'created_date','')::date, current_date),
    v_actor)
  returning id into v_id;

  return jsonb_build_object('id', v_id, 'duplicate', false);
end $$;

revoke all on function public.create_or_merge_lead(jsonb, text) from public, anon;
grant execute on function public.create_or_merge_lead(jsonb, text) to authenticated, service_role;

-- ---------------------------------------------------------------------
-- 4. Row Level Security
-- ---------------------------------------------------------------------
alter table public.profiles      enable row level security;
alter table public.agents        enable row level security;
alter table public.leads         enable row level security;
alter table public.activities    enable row level security;
alter table public.google_tokens enable row level security;   -- no policies: server only

-- profiles
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated
  using (user_id = auth.uid() or public.crm_role() in ('owner','admin'));
drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles for update to authenticated
  using (public.crm_role() = 'owner') with check (public.crm_role() = 'owner');
drop policy if exists profiles_delete on public.profiles;
create policy profiles_delete on public.profiles for delete to authenticated
  using (public.crm_role() = 'owner' and user_id <> auth.uid());

-- agents
drop policy if exists agents_select on public.agents;
create policy agents_select on public.agents for select to authenticated using (true);
drop policy if exists agents_write on public.agents;
create policy agents_write on public.agents for all to authenticated
  using (public.crm_role() in ('owner','admin'))
  with check (public.crm_role() in ('owner','admin'));

-- leads
drop policy if exists leads_select on public.leads;
create policy leads_select on public.leads for select to authenticated
  using (public.crm_can_see(sdr, closer, call_task_agent, created_by));
drop policy if exists leads_insert on public.leads;
create policy leads_insert on public.leads for insert to authenticated
  with check (public.crm_role() in ('owner','admin','agent'));
drop policy if exists leads_update on public.leads;
create policy leads_update on public.leads for update to authenticated
  using (public.crm_role() in ('owner','admin')
         or (public.crm_role() = 'agent' and public.crm_can_see(sdr, closer, call_task_agent, created_by)))
  with check (public.crm_role() in ('owner','admin','agent'));
drop policy if exists leads_delete on public.leads;
create policy leads_delete on public.leads for delete to authenticated
  using (public.crm_role() in ('owner','admin'));

-- activities (visible when the lead is visible)
drop policy if exists activities_select on public.activities;
create policy activities_select on public.activities for select to authenticated
  using (exists (select 1 from public.leads l where l.id = lead_id));
drop policy if exists activities_insert on public.activities;
create policy activities_insert on public.activities for insert to authenticated
  with check (public.crm_role() in ('owner','admin','agent')
              and exists (select 1 from public.leads l where l.id = lead_id));
drop policy if exists activities_update on public.activities;
create policy activities_update on public.activities for update to authenticated
  using (public.crm_role() in ('owner','admin'));
drop policy if exists activities_delete on public.activities;
create policy activities_delete on public.activities for delete to authenticated
  using (public.crm_role() in ('owner','admin'));

-- ---------------------------------------------------------------------
-- 5. Realtime (live updates for everybody)
-- ---------------------------------------------------------------------
do $$
begin
  begin alter publication supabase_realtime add table public.leads;      exception when others then null; end;
  begin alter publication supabase_realtime add table public.activities; exception when others then null; end;
  begin alter publication supabase_realtime add table public.agents;     exception when others then null; end;
end $$;

-- ---------------------------------------------------------------------
-- 6. Seed: the team
-- ---------------------------------------------------------------------
insert into public.agents (name, role_label) values
  ('Kevin Raymond', 'CEO / Owner'),
  ('Leo', 'Closer'),
  ('Peter', 'Closer')
on conflict (name) do nothing;
