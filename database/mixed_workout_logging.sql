-- Review and apply before enabling mixed workouts. Supersedes player_workout_completions.sql.
begin;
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
grant select,insert on public.player_workout_completions to authenticated;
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
-- All legacy records retain their original values. New writes must supply session_date.
-- Before production activation, restrict daily_workouts and workout_assignments writes
-- to approved admins and validate log writes against authorized prescriptions.
commit;
