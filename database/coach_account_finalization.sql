-- Replaces the insert-only auth trigger with an explicit, service-role-only
-- transaction called after GoTrue has finished creating the Auth user.
begin;

create or replace function public.finalize_eagle_strength_coach(
  p_user_id uuid, p_creator_id uuid, p_full_name text, p_email text,
  p_coaching_position text default null
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  target public.profiles%rowtype;
  coach_name text := btrim(p_full_name);
  coach_position text := nullif(btrim(p_coaching_position), '');
  coach_email text := lower(btrim(p_email));
begin
  if current_user <> 'service_role' then
    raise exception 'Only the account provisioning service can finalize a coach';
  end if;
  if p_creator_id = p_user_id or not exists (
    select 1 from public.profiles where id = p_creator_id
      and role = 'admin' and approval_status = 'approved'
  ) then
    raise exception 'Coach creation requires an approved administrator';
  end if;
  if coach_name is null or char_length(coach_name) not between 1 and 120
     or char_length(coalesce(coach_position, '')) > 120
     or coach_email is null or char_length(coach_email) > 254
     or coach_email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' then
    raise exception 'Invalid coach details';
  end if;

  select * into target from public.profiles where id = p_user_id for update;
  if not found then raise exception 'Auth profile is missing'; end if;

  -- Only a newly-created, not-yet-approved login may be activated.
  -- A retry after a successful transaction is harmless, but it must not
  -- overwrite an existing coach or turn an existing player into an admin.
  if target.role = 'admin' and target.approval_status = 'approved'
    and target.requested_role = 'coach' and target.email = coach_email
    and exists(select 1 from public.coaches c where c.profile_id = p_user_id) then
    return p_user_id;
  end if;
  if target.role is distinct from 'player' or target.approval_status is distinct from 'pending'
    or target.athlete_id is not null
    or exists(select 1 from public.coaches where profile_id = p_user_id) then
    raise exception 'The existing profile cannot be automatically converted';
  end if;

  update public.profiles set full_name=coach_name,email=coach_email,role='admin',
    requested_role='coach',approval_status='approved',athlete_id=null
    where id=p_user_id;
  insert into public.coaches(profile_id,full_name,coaching_position)
    values(p_user_id,coach_name,coach_position);

  return p_user_id;
end;
$$;

revoke all on function public.finalize_eagle_strength_coach(uuid,uuid,text,text,text) from public, anon, authenticated;
grant execute on function public.finalize_eagle_strength_coach(uuid,uuid,text,text,text) to service_role;

-- GoTrue may populate app_metadata and confirm email in later updates.
-- Do not attempt staff provisioning during its initial INSERT.
-- Keep the old function for migration compatibility, but retire its behavior.
create or replace function private.provision_eagle_strength_coach()
returns trigger language plpgsql security invoker set search_path = ''
as $$ begin return new; end; $$;
revoke all on function private.provision_eagle_strength_coach() from public, anon, authenticated;

commit;
