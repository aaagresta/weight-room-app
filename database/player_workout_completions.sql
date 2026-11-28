-- Apply to a test database first, before deploying the new workout page.
create table public.player_workout_completions (
  athlete_id uuid not null references public.athletes(id) on delete cascade,
  workout_id uuid not null references public.daily_workouts(id) on delete cascade,
  completed_at timestamptz not null default now(),
  primary key (athlete_id, workout_id)
);
alter table public.player_workout_completions enable row level security;
revoke all on public.player_workout_completions from public, anon, authenticated;
grant select, insert on public.player_workout_completions to authenticated;
create policy completion_read on public.player_workout_completions for select to authenticated
using (public.is_admin(auth.uid()) or exists (
 select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='player'
 and p.approval_status='approved' and p.athlete_id=player_workout_completions.athlete_id
));
create policy completion_insert on public.player_workout_completions for insert to authenticated
with check (
 exists (select 1 from public.profiles p join public.athletes a on a.id=p.athlete_id
 join public.daily_workouts w on w.id=player_workout_completions.workout_id
 where p.id=(select auth.uid()) and p.role='player' and p.approval_status='approved'
 and p.athlete_id=player_workout_completions.athlete_id and a.team_level=w.team_level
 and exists (select 1 from jsonb_array_elements(w.workout_data->'exercises') e
 cross join lateral jsonb_array_elements(e->'sets') s)
 and not exists (
 select 1 from jsonb_array_elements(w.workout_data->'exercises') e
 cross join lateral jsonb_array_elements(e->'sets') s
 where not exists (select 1 from public.player_workout_logs l
 where l.athlete_id=p.athlete_id and l.workout_id=w.id
 and l.exercise=e->>'name' and l.set_number=(s->>'setNumber')::integer
 and l.weight is not null and l.weight>=0 and l.reps_completed is not null and l.reps_completed>=0)
 ))
);
