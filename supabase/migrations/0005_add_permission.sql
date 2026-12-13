-- =====================================================================
--  Separate "add" permission (create new records), independent of edit.
--  Run once in Supabase -> SQL Editor after 0004. Safe to re-run.
--  Existing roles keep working: "add" starts as a copy of "edit".
-- =====================================================================

update public.roles r
   set permissions = coalesce((
         select jsonb_object_agg(e.key,
                  e.value || jsonb_build_object('add',
                    coalesce((e.value->>'add')::boolean, (e.value->>'edit')::boolean, false)))
           from jsonb_each(r.permissions) e), '{}'::jsonb)
 where r.name <> 'owner';

-- New leads need "Lead data: add"
drop policy if exists leads_insert on public.leads;
create policy leads_insert on public.leads for insert to authenticated
  with check (public.crm_perm('leads','add'));

-- New agents (SDRs) need "Agents: add"
drop policy if exists agents_insert on public.agents;
create policy agents_insert on public.agents for insert to authenticated
  with check (public.crm_perm('agents','add'));

-- Creating a lead through the app / duplicate check needs "Lead data: add"
create or replace function public.create_or_merge_lead(p jsonb, p_note text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_email  text := lower(btrim(coalesce(p->>'email','')));
  v_phone  text := right(regexp_replace(coalesce(p->>'phone',''), '\D', '', 'g'), 10);
  v_id     uuid;
  v_actor  uuid := auth.uid();
  v_msg    text;
begin
  if not (coalesce(auth.role(),'') = 'service_role' or public.crm_perm('leads','add')) then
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

select name, permissions->'leads' as lead_permissions from public.roles order by name;
