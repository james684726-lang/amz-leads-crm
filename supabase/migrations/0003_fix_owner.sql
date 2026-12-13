-- Repair: give every login a profile and make the first user the owner.
grant usage on schema public to anon, authenticated, service_role;
grant select, insert, update, delete on public.leads, public.activities, public.agents, public.profiles to authenticated;
grant all on all tables in schema public to service_role;
grant execute on function public.crm_role(), public.crm_agent_name(), public.crm_can_see(text, text, text, uuid) to authenticated, service_role;
grant execute on function public.create_or_merge_lead(jsonb, text) to authenticated, service_role;

insert into public.profiles (user_id, email, full_name, role)
select u.id, u.email, split_part(u.email, '@', 1), 'agent'
from auth.users u
where not exists (select 1 from public.profiles p where p.user_id = u.id);

update public.profiles set role = 'owner'
where not exists (select 1 from public.profiles where role = 'owner')
  and user_id = (select u.id from auth.users u order by u.created_at limit 1);

select email, role from public.profiles;
