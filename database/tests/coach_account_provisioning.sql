-- Regression: Auth inserts the pending profile, then updates app_metadata.
-- Test the real service_role and roll everything back.
begin;
do $setup$
declare creator uuid; target uuid := gen_random_uuid(); player uuid := gen_random_uuid();
begin
  select id into creator from public.profiles where role='admin' and approval_status='approved' limit 1;
  if creator is null then raise exception 'An approved admin is required'; end if;
  perform set_config('test.coach_creator',creator::text,true);
  perform set_config('test.coach_target',target::text,true);
  perform set_config('test.coach_player',player::text,true);
  insert into auth.users(id,email,raw_app_meta_data,raw_user_meta_data)
    values(target,target::text||'@example.invalid','{}','{}'), (player,player::text||'@example.invalid','{}','{}');
  update auth.users set raw_app_meta_data=jsonb_build_object('eagle_strength_coach_provision',
    jsonb_build_object('created_by',creator,'full_name','Test Staff')), email_confirmed_at=now() where id=target;
  if not exists(select 1 from public.profiles where id=target and role='player' and approval_status='pending') then
    raise exception 'Expected a pending profile before explicit finalization';
  end if;
  update public.profiles set approval_status='approved' where id=player;
  if has_function_privilege('authenticated','public.finalize_eagle_strength_coach(uuid,uuid,text,text,text)','EXECUTE')
    or has_function_privilege('anon','public.finalize_eagle_strength_coach(uuid,uuid,text,text,text)','EXECUTE') then
    raise exception 'Unauthorized role can invoke coach provisioning';
  end if;
end
$setup$;

set local role service_role;
do $verify$
declare creator uuid:=current_setting('test.coach_creator')::uuid; target uuid:=current_setting('test.coach_target')::uuid;
 player uuid:=current_setting('test.coach_player')::uuid; target_email text:=target::text||'@example.invalid';
begin
  if public.finalize_eagle_strength_coach(target,creator,'Test Staff',target_email,'DB') is distinct from target then
    raise exception 'Failed to finalize coach profile';
  end if;
  if not exists(select 1 from public.profiles p join public.coaches c on c.profile_id=p.id
      where p.id=target and p.role='admin' and p.approval_status='approved' and p.requested_role='coach'
        and p.email=target_email and c.full_name='Test Staff' and c.coaching_position='DB' and p.athlete_id is null) then
    raise exception 'The coach would not appear in the Coaches list';
  end if;
  -- Repeated finalization does not create duplicates or modify an existing coach.
  perform public.finalize_eagle_strength_coach(target,creator,'Changed Name',target_email,'Changed Position');
  if (select count(*) from public.coaches where profile_id=target and full_name='Test Staff') <> 1 then
    raise exception 'Idempotency failed';
  end if;
  begin
    perform public.finalize_eagle_strength_coach(player,creator,'Approved Player',player::text||'@example.invalid',null);
    raise exception 'Existing player was elevated';
  exception when others then
    if sqlerrm <> 'The existing profile cannot be automatically converted' then raise; end if;
  end;
end
$verify$;
reset role;
rollback;