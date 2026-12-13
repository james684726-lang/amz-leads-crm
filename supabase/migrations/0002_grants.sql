-- Table permissions for signed-in users. Row Level Security (0001) still decides WHICH rows each role sees.
-- Newer Supabase projects no longer grant these automatically.
grant usage on schema public to anon, authenticated, service_role;
grant select, insert, update, delete on public.leads, public.activities, public.agents, public.profiles to authenticated;
grant all on all tables in schema public to service_role;
grant execute on function public.crm_role(), public.crm_agent_name(), public.crm_can_see(text, text, text, uuid) to authenticated, service_role;
grant execute on function public.create_or_merge_lead(jsonb, text) to authenticated, service_role;
-- google_tokens is intentionally NOT granted to authenticated: only the backend can read it.
