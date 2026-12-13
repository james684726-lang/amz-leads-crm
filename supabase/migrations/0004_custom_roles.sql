-- =====================================================================
--  Custom roles with View / Edit / Delete permissions per section.
--  Run once in Supabase -> SQL Editor (after 0001, 0002, 0003). Safe to re-run.
--
--  * "leads" row  = the lead data itself, enforced by the database (RLS).
--  * page rows    = which sidebar pages a role sees and whether the
--                   edit / delete buttons appear on those pages.
--  * "agents"     = agent list, edit/delete enforced by the database.
--  * "export"     = may use the export buttons (view only).
--  * The "owner" role always has every permission and cannot be changed.
--    Only the owner can manage users and roles.
-- =====================================================================

create table if not exists public.roles (
  name        text primary key,
  label       text not null,
  lead_scope  text not null default 'own' check (lead_scope in ('all','own')),
  permissions jsonb not null default '{}'::jsonb,
  is_system   boolean not null default false,
  created_at  timestamptz not null default now()
);

-- Default roles (same behaviour as before). Existing rows are never overwritten.
with s(k) as (values
  ('leads'),('today'),('follow_up'),('calendar'),('final_reports'),('team_calls'),('agents'),
  ('meetings'),('installment'),('upselling'),('not_attending'),('support'),('verified'),
  ('unverified'),('pipeline'),('templates'),('export'),('settings'))
insert into public.roles (name, label, lead_scope, is_system, permissions)
select 'owner', 'Owner', 'all', true, '{}'::jsonb
union all
select 'admin', 'Admin (manager)', 'all', true,
       jsonb_object_agg(k, jsonb_build_object('view', true, 'edit', true, 'delete', true)) from s
union all
select 'agent', 'Agent (SDR / closer)', 'own', true,
       jsonb_object_agg(k, jsonb_build_object(
         'view',   k not in ('settings','export'),
         'edit',   k not in ('settings','export','agents','templates'),
         'delete', false)) from s
union all
select 'export', 'Export (read-only)', 'all', true,
       jsonb_object_agg(k, jsonb_build_object('view', k <> 'settings', 'edit', false, 'delete', false)) from s
on conflict (name) do nothing;

-- profiles.role now points at the roles table instead of a fixed list
alter table public.profiles drop constraint if exists profiles_role_check;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_role_fkey') then
    alter table public.profiles
      add constraint profiles_role_fkey foreign key (role) references public.roles(name) on update cascade;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- Permission helpers
-- ---------------------------------------------------------------------
create or replace function public.crm_perm(p_section text, p_action text)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((
    select case when r.name = 'owner' then true
                else coalesce((r.permissions -> p_section ->> p_action)::boolean, false) end
    from public.profiles p join public.roles r on r.name = p.role
    where p.user_id = auth.uid()), false)
$$;

create or replace function public.crm_lead_scope()
returns text language sql stable security definer set search_path = public as $$
  select r.lead_scope from public.profiles p join public.roles r on r.name = p.role where p.user_id = auth.uid()
$$;

create or replace function public.crm_can_see(p_sdr text, p_closer text, p_cta text, p_created_by uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select case
    when public.crm_role() = 'owner' then true
    when not public.crm_perm('leads', 'view') then false
    when public.crm_lead_scope() = 'all' then true
    else p_created_by = auth.uid()
      or (public.crm_agent_name() <> '' and public.crm_agent_name() in (
            lower(btrim(coalesce(p_sdr,''))),
            lower(btrim(coalesce(p_closer,''))),
            lower(btrim(coalesce(p_cta,'')))))
  end
$$;

-- New logins: role comes from the invite / create form, must exist, never "owner" by itself
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_role text := coalesce(new.raw_user_meta_data->>'role', 'agent');
begin
  if not exists (select 1 from public.profiles where role = 'owner') then
    v_role := 'owner';
  elsif v_role = 'owner' or not exists (select 1 from public.roles where name = v_role) then
    v_role := 'agent';
  end if;
  insert into public.profiles (user_id, email, full_name, role, agent_name)
  values (new.id, new.email,
          coalesce(nullif(new.raw_user_meta_data->>'full_name',''), split_part(new.email, '@', 1)),
          v_role, nullif(new.raw_user_meta_data->>'agent_name', ''))
  on conflict (user_id) do nothing;
  return new;
end $$;

-- create_or_merge_lead: needs "leads: edit"
create or replace function public.create_or_merge_lead(p jsonb, p_note text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_email  text := lower(btrim(coalesce(p->>'email','')));
  v_phone  text := right(regexp_replace(coalesce(p->>'phone',''), '\D', '', 'g'), 10);
  v_id     uuid;
  v_actor  uuid := auth.uid();
  v_msg    text;
begin
  if not (coalesce(auth.role(),'') = 'service_role' or public.crm_perm('leads','edit')) then
    raise exception 'not allowed';
  end if;

  select id into v_id from public.leads
   where (v_email <> '' and email_lower = v_email)
      or (length(v_phone) >= 7 and phone_digits = v_phone)
   order by created_at limit 1;

  if v_id is not null then
    v_msg := coalesce(p_note, 'Duplicate submission received')
          || coalesce(' · ' || nullif(p->>'name',''), '')
          || coalesce(' · ' || nullif(p->>'phone',''), '')
          || coalesce(' · ' || nullif(p->>'email',''), '')
          || coalesce(' · SDR: ' || nullif(p->>'sdr',''), '')
          || coalesce(' · ' || nullif(p->>'notes',''), '');
    insert into public.activities (lead_id, kind, note, user_id) values (v_id, 'Note', v_msg, v_actor);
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
    nullif(btrim(p->>'phone'),''), nullif(btrim(p->>'email'),''), nullif(btrim(p->>'company'),''),
    coalesce(nullif(p->>'stage',''), 'New'), nullif(p->>'meeting_status',''),
    nullif(p->>'meeting_date','')::date, nullif(p->>'meeting_time',''), nullif(p->>'time_zone',''),
    nullif(p->>'month',''), nullif(btrim(p->>'sdr'),''), nullif(btrim(p->>'closer'),''),
    nullif(btrim(p->>'call_task_agent'),''),
    coalesce(nullif(p->>'pending_amount','')::numeric, 0), coalesce(nullif(p->>'paid_amount','')::numeric, 0),
    nullif(p->>'service',''), nullif(p->>'next_followup_date','')::date, nullif(p->>'next_step_type',''),
    nullif(p->>'final_report_date','')::date, nullif(p->>'verification',''), nullif(p->>'verification_status',''),
    nullif(p->>'notes',''), nullif(p->>'team_notes',''), nullif(p->>'linkedin',''), nullif(p->>'zillow',''),
    nullif(p->>'instagram',''), nullif(p->>'facebook',''), nullif(p->>'sheet_row','')::integer,
    nullif(p->>'todo_date','')::date, coalesce(nullif(p->>'created_date','')::date, current_date), v_actor)
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'duplicate', false);
end $$;

-- ---------------------------------------------------------------------
-- Row Level Security based on permissions
-- ---------------------------------------------------------------------
alter table public.roles enable row level security;
drop policy if exists roles_select on public.roles;
create policy roles_select on public.roles for select to authenticated using (true);
drop policy if exists roles_write on public.roles;
create policy roles_write on public.roles for all to authenticated
  using (public.crm_role() = 'owner' and name <> 'owner')
  with check (public.crm_role() = 'owner' and name <> 'owner');

drop policy if exists leads_insert on public.leads;
create policy leads_insert on public.leads for insert to authenticated
  with check (public.crm_perm('leads','edit'));
drop policy if exists leads_update on public.leads;
create policy leads_update on public.leads for update to authenticated
  using (public.crm_perm('leads','edit') and public.crm_can_see(sdr, closer, call_task_agent, created_by))
  with check (public.crm_perm('leads','edit'));
drop policy if exists leads_delete on public.leads;
create policy leads_delete on public.leads for delete to authenticated
  using (public.crm_perm('leads','delete') and public.crm_can_see(sdr, closer, call_task_agent, created_by));

drop policy if exists activities_insert on public.activities;
create policy activities_insert on public.activities for insert to authenticated
  with check (public.crm_perm('leads','edit') and exists (select 1 from public.leads l where l.id = lead_id));
drop policy if exists activities_update on public.activities;
create policy activities_update on public.activities for update to authenticated
  using (public.crm_perm('leads','edit') and exists (select 1 from public.leads l where l.id = lead_id));
drop policy if exists activities_delete on public.activities;
create policy activities_delete on public.activities for delete to authenticated
  using (public.crm_perm('leads','delete') and exists (select 1 from public.leads l where l.id = lead_id));

drop policy if exists agents_write on public.agents;
drop policy if exists agents_insert on public.agents;
create policy agents_insert on public.agents for insert to authenticated with check (public.crm_perm('agents','edit'));
drop policy if exists agents_update on public.agents;
create policy agents_update on public.agents for update to authenticated using (public.crm_perm('agents','edit'));
drop policy if exists agents_delete on public.agents;
create policy agents_delete on public.agents for delete to authenticated using (public.crm_perm('agents','delete'));

-- ---------------------------------------------------------------------
-- Permissions on the new table / functions
-- ---------------------------------------------------------------------
grant select, insert, update, delete on public.roles to authenticated;
grant all on public.roles to service_role;
grant execute on function public.crm_perm(text, text), public.crm_lead_scope() to authenticated, service_role;

do $$ begin
  begin alter publication supabase_realtime add table public.roles; exception when others then null; end;
end $$;

select name, label, lead_scope from public.roles order by is_system desc, name;
