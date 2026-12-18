-- Additive, isolated room controller state. Existing live_room_sessions is unchanged.
begin;
create table public.live_training_sessions (
  scope text primary key check (scope in ('preview','production')),
  revision bigint not null default 1 check (revision > 0),
  payload jsonb not null check (jsonb_typeof(payload)='object' and payload ? 'version' and payload->>'version'='1' and octet_length(payload::text) <= 1000000),
  updated_at timestamptz not null default now()
);
alter table public.live_training_sessions enable row level security;
revoke all on public.live_training_sessions from public, anon, authenticated;
grant select,insert,update on public.live_training_sessions to authenticated;
create policy training_session_admin_select on public.live_training_sessions for select to authenticated using (public.is_admin((select auth.uid())));
create policy training_session_admin_insert on public.live_training_sessions for insert to authenticated with check (public.is_admin((select auth.uid())));
create policy training_session_admin_update on public.live_training_sessions for update to authenticated using (public.is_admin((select auth.uid()))) with check (public.is_admin((select auth.uid())));
-- Simple invoker clock, no access to personal data or privileged operations.
create function public.read_live_training_session(p_scope text) returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('server_time',statement_timestamp(),'session',(select to_jsonb(s) from public.live_training_sessions s where s.scope=p_scope))
$$;
revoke all on function public.read_live_training_session(text) from public, anon, authenticated;
grant execute on function public.read_live_training_session(text) to authenticated;
commit;
