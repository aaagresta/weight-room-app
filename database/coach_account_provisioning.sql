-- The public signup flow still creates pending player profiles.
-- Only Auth admin-created users carrying trusted app_metadata can use this path.
begin;

create or replace function private.provision_eagle_strength_coach()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  metadata jsonb := new.raw_app_meta_data -> 'eagle_strength_coach_provision';
  coach_name text := btrim(metadata ->> 'full_name');
  coach_position text := nullif(btrim(metadata ->> 'coaching_position'), '');
  creator uuid;
begin
  if metadata is null then return new; end if;

  creator := (metadata ->> 'created_by')::uuid;
  if creator is null or not exists (
    select 1 from public.profiles
    where id = creator and role = 'admin' and approval_status = 'approved'
  ) then
    raise exception 'Coach creation requires an approved administrator';
  end if;

  if coach_name is null or char_length(coach_name) not between 1 and 120
    or char_length(coalesce(coach_position, '')) > 120
    or new.email is null or new.email_confirmed_at is null then
    raise exception 'Invalid coach account details';
  end if;

  -- on_auth_user_created runs first, producing the default pending profile.
  update public.profiles
  set full_name = coach_name,
      email = new.email,
      role = 'admin',
      requested_role = 'coach',
      approval_status = 'approved',
      athlete_id = null
  where id = new.id;
  if not found then raise exception 'Coach profile was not initialized'; end if;

  insert into public.coaches (profile_id, full_name, coaching_position)
  values (new.id, coach_name, coach_position);
  return new;
end;
$$;

revoke all on function private.provision_eagle_strength_coach() from public, anon, authenticated;

drop trigger if exists zz_eagle_strength_coach_profile on auth.users;
create trigger zz_eagle_strength_coach_profile
  after insert on auth.users
  for each row
  when (new.raw_app_meta_data ? 'eagle_strength_coach_provision')
  execute function private.provision_eagle_strength_coach();

-- Staff contact information is restricted to approved staff.
alter table public.coaches enable row level security;
drop policy if exists "Approved admins manage coaches" on public.coaches;
create policy "Approved admins manage coaches"
  on public.coaches
  for all
  to authenticated
  using (public.is_admin((select auth.uid())))
  with check (public.is_admin((select auth.uid())));

-- Pin the existing coach update trigger's search path as well.
alter function public.update_coaches_updated_at() set search_path = '';

commit;
