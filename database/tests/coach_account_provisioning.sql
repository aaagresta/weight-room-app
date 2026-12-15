begin;
do $verify$
declare creator uuid; player uuid; new_coach uuid := gen_random_uuid(); new_player uuid := gen_random_uuid(); denied uuid := gen_random_uuid();
begin
 select id into creator from public.profiles where role='admin' and approval_status='approved' limit 1;
 select id into player from public.profiles where role='player' and approval_status='approved' limit 1;
 if creator is null or player is null then raise exception 'Missing test prerequisites'; end if;
 insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
 values(new_coach, new_coach::text||'@example.invalid', now(),
   jsonb_build_object('eagle_strength_coach_provision',jsonb_build_object('created_by',creator,'full_name','Provisioning Test','coaching_position','Test position')), '{}');
 if not exists (select 1 from public.profiles p join public.coaches c on c.profile_id=p.id
  where p.id=new_coach and p.role='admin' and p.approval_status='approved' and p.requested_role='coach' and p.full_name='Provisioning Test' and c.coaching_position='Test position')
 then raise exception 'Coach provisioning failed'; end if;
 insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
 values(new_player,new_player::text||'@example.invalid',now(),'{}',
  jsonb_build_object('eagle_strength_coach_provision',jsonb_build_object('created_by',creator,'full_name','Forged','coaching_position','Test')));
 if not exists (select 1 from public.profiles where id=new_player and role='player' and approval_status='pending')
  or exists (select 1 from public.coaches where profile_id=new_player)
 then raise exception 'Untrusted metadata elevated player'; end if;
 begin
 insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data)
 values(denied,denied::text||'@example.invalid',now(),
 jsonb_build_object('eagle_strength_coach_provision',jsonb_build_object('created_by',player,'full_name','Denied')));
 raise exception 'Unauthorized provisioning unexpectedly succeeded';
 exception when others then
 if sqlerrm <> 'Coach creation requires an approved administrator' then raise; end if;
 end;
end;
$verify$;
rollback;