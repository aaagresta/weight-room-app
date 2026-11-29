-- Apply before deploying mixed logging. Supersedes player_workout_completions.sql.
begin;
alter table public.daily_workouts enable row level security;
alter table public.workout_assignments enable row level security;
alter table public.workout_assignments_backup enable row level security;

create policy assignments_admin on public.workout_assignments for all to authenticated
 using (public.is_admin(auth.uid())) with check (public.is_admin(auth.uid()));
create policy assignments_player_read on public.workout_assignments for select to authenticated
 using (is_visible and exists (
   select 1 from public.profiles p join public.athletes a on a.id = p.athlete_id
   where p.id = auth.uid() and p.role = 'player' and p.approval_status = 'approved'
   and (workout_assignments.athlete_id = a.id
     or (workout_assignments.athlete_id is null and lower(trim(workout_assignments.team_level)) = lower(trim(a.team_level))))
 ));
create policy workouts_admin on public.daily_workouts for all to authenticated
 using (public.is_admin(auth.uid())) with check (public.is_admin(auth.uid()));
create policy workouts_player_read on public.daily_workouts for select to authenticated
 using (exists (
   select 1 from public.profiles p join public.athletes a on a.id = p.athlete_id
   where p.id = auth.uid() and p.role = 'player' and p.approval_status = 'approved'
   and (a.team_level = daily_workouts.team_level or exists (
     select 1 from public.workout_assignments wa
     where wa.workout_id = daily_workouts.id and wa.is_visible
   ))
 ));

alter table public.player_workout_logs add column measurement_type text not null default 'weighted' check(measurement_type in ('weighted','reps','timed','duration','distance'));
alter table public.player_workout_logs add column target_seconds integer check(target_seconds>=0);
alter table public.player_workout_logs add column seconds_completed integer check(seconds_completed>=0);
alter table public.player_workout_logs add column target_distance numeric check(target_distance>=0);
alter table public.player_workout_logs add column distance_completed numeric check(distance_completed>=0);
create table public.player_workout_completions(
 athlete_id uuid not null references public.athletes(id) on delete cascade,
 workout_id uuid not null references public.daily_workouts(id) on delete cascade,
 completed_at timestamptz not null default now(),
 primary key(athlete_id,workout_id)
);
alter table public.player_workout_completions enable row level security;
revoke all on public.player_workout_completions from public,anon,authenticated;
grant select on public.player_workout_completions to authenticated;
grant insert (athlete_id, workout_id) on public.player_workout_completions to authenticated;
create policy completion_read on public.player_workout_completions for select to authenticated using(public.is_admin(auth.uid()) or exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='player' and p.approval_status='approved' and p.athlete_id=player_workout_completions.athlete_id));
create policy completion_insert on public.player_workout_completions for insert to authenticated with check(
 exists(select 1 from public.profiles p join public.athletes a on a.id=p.athlete_id join public.daily_workouts w on w.id=player_workout_completions.workout_id
 where p.id=auth.uid() and p.role='player' and p.approval_status='approved' and p.athlete_id=player_workout_completions.athlete_id and a.team_level=w.team_level
 and exists(select 1 from jsonb_array_elements(w.workout_data->'exercises') e cross join lateral jsonb_array_elements(e->'sets') s)
 and not exists(select 1 from jsonb_array_elements(w.workout_data->'exercises') e cross join lateral jsonb_array_elements(e->'sets') s
 where not exists(select 1 from public.player_workout_logs l where l.athlete_id=p.athlete_id and l.workout_id=w.id and l.workout_date=w.workout_date and l.exercise=e->>'name' and l.set_number=(s->>'setNumber')::integer
 and l.measurement_type=coalesce(e->>'mode','weighted')
 and case l.measurement_type when 'weighted' then l.weight>=0 and l.reps_completed>=0 when 'reps' then l.reps_completed>=0 when 'timed' then l.seconds_completed>=0 when 'duration' then l.seconds_completed>=0 when 'distance' then l.distance_completed>=0 else false end))
 ));
-- Keep the current production client compatible when it omits session_date.
-- Players may only write prescribed sets for their own team workouts.
create function private.validate_player_workout_set() returns trigger
 language plpgsql set search_path = '' as $$
declare
 prescription record;
 training_date date := (now() at time zone 'America/New_York')::date;
begin
 if current_user <> 'authenticated' or public.is_admin(auth.uid()) then
   return new;
 end if;
 if tg_op = 'UPDATE' and (new.id,new.athlete_id,new.workout_id,new.workout_date,new.exercise,new.set_number,new.created_at)
    is distinct from (old.id,old.athlete_id,old.workout_id,old.workout_date,old.exercise,old.set_number,old.created_at) then
   raise exception 'A logged set cannot be moved to a different prescription' using errcode = '42501';
 end if;
 select w.workout_date, w.team_level, w.title, coalesce(e->>'mode','weighted') as mode,
        (s->>'targetReps')::numeric as target
 into prescription
 from public.daily_workouts w
 join public.athletes a on a.id = new.athlete_id and a.team_level = w.team_level
 join public.profiles p on p.athlete_id = a.id
 cross join lateral jsonb_array_elements(w.workout_data->'exercises') e
 cross join lateral jsonb_array_elements(e->'sets') s
 where p.id = auth.uid() and p.role = 'player' and p.approval_status = 'approved'
   and w.id = new.workout_id and w.workout_date <= training_date
   and w.workout_date = new.workout_date and e->>'name' = new.exercise
   and s->>'setNumber' = new.set_number::text
 limit 1;
 if not found or new.measurement_type <> prescription.mode then
   raise exception 'Set is outside the assigned workout prescription' using errcode = '42501';
 end if;
 perform pg_advisory_xact_lock(hashtextextended(new.athlete_id::text || ':' || new.workout_id::text, 0));
 if exists (select 1 from public.player_workout_completions c
            where c.athlete_id = new.athlete_id and c.workout_id = new.workout_id) then
   raise exception 'Submitted workouts are locked' using errcode = '42501';
 end if;
 new.session_date := training_date;
 new.team_level := prescription.team_level;
 new.workout_name := prescription.title;
 new.target_reps := case when prescription.mode in ('weighted','reps') then prescription.target end;
 new.target_seconds := case when prescription.mode in ('timed','duration') then prescription.target end;
 new.target_distance := case when prescription.mode = 'distance' then prescription.target end;
 if not coalesce(case prescription.mode
   when 'weighted' then (new.weight >= 0 and new.weight < 'Infinity'::numeric
     or new.weight is null and nullif(trim(new.notes),'') is not null)
     and new.reps_completed >= 0 and new.seconds_completed is null and new.distance_completed is null
   when 'reps' then new.reps_completed >= 0 and new.weight is null and new.seconds_completed is null and new.distance_completed is null
   when 'timed' then new.seconds_completed >= 0 and new.weight is null and new.reps_completed is null and new.distance_completed is null
   when 'duration' then new.seconds_completed >= 0 and new.weight is null and new.reps_completed is null and new.distance_completed is null
   when 'distance' then new.distance_completed >= 0 and new.distance_completed < 'Infinity'::numeric
     and new.weight is null and new.reps_completed is null and new.seconds_completed is null
   else false end, false) then
   raise exception 'Invalid completed measurement for this set' using errcode = '23514';
 end if;
 return new;
end
$$;

create trigger validate_player_workout_set before insert or update on public.player_workout_logs
 for each row execute function private.validate_player_workout_set();
drop policy own_player_delete on public.player_workout_logs;

create function private.lock_workout_submission() returns trigger
 language plpgsql set search_path = '' as $$
begin
 perform pg_advisory_xact_lock(hashtextextended(new.athlete_id::text || ':' || new.workout_id::text, 0));
 return new;
end
$$;
create trigger lock_workout_submission before insert on public.player_workout_completions
 for each row execute function private.lock_workout_submission();

create policy player_photo_admin_read on storage.objects for select to authenticated
 using (bucket_id = 'player-photos' and public.is_admin(auth.uid()));
commit;
