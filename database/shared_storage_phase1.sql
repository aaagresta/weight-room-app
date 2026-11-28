-- Phase 1: additive shared storage. Review before applying to production.
-- Does not delete existing athletes, maxes, attendance, workouts or exercise rows.
-- Apply once as a migration; supersedes database/exercise_library_categories.sql.
begin;
alter table public.exercise_library add column if not exists description text;
alter table public.exercise_library add column if not exists video_url text;
alter table public.exercise_library add column if not exists measurement_type text not null default 'weighted'
 check (measurement_type in ('weighted','reps','timed','duration','distance'));
create table public.exercise_library_categories (
 id uuid primary key default gen_random_uuid(),
 name text not null check (length(trim(name)) between 1 and 100 and lower(trim(name)) not in ('uncategorized','__new'))
);
create unique index exercise_library_categories_name_key on public.exercise_library_categories(lower(trim(name)));
insert into public.exercise_library_categories(name)
 select min(trim(category)) from public.exercise_library
 where nullif(trim(category),'') is not null and lower(trim(category)) not in ('uncategorized','__new')
 group by lower(trim(category));
create table public.workout_folders (
 id uuid primary key default gen_random_uuid(),
 name text not null check (length(trim(name)) between 1 and 80),
 created_at timestamptz not null default now()
);
create unique index workout_folders_name_key on public.workout_folders(lower(trim(name)));
create table public.workout_folder_links (
 workout_id uuid primary key references public.daily_workouts(id) on delete cascade,
 folder_id uuid not null references public.workout_folders(id) on delete cascade
);
create index workout_folder_links_folder_idx on public.workout_folder_links(folder_id);
create table public.team_calendar_events (
 id uuid primary key default gen_random_uuid(),
 title text not null check (length(trim(title)) between 1 and 120),
 start_date date not null,
 end_date date not null check(end_date>=start_date),
 start_time time,
 location text not null default '' check(length(location)<=300),
 category text not null check(category in ('Lifting','Practice','Game','Meeting','Camp','Other')),
 notes text not null default '' check(length(notes)<=5000),
 audience text not null default 'coaches' check(audience in ('everyone','coaches')),
 created_at timestamptz not null default now()
);
create index team_calendar_events_dates_idx on public.team_calendar_events(start_date,end_date);
-- Require approval and appropriate role for all new resources.
do $$
declare t text;
begin
 foreach t in array array['exercise_library_categories','workout_folders','workout_folder_links','team_calendar_events'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from public, anon, authenticated',t);
  execute format('grant select,insert,update,delete on public.%I to authenticated',t);
  execute format('create policy approved_admin_manage on public.%I for all to authenticated using (exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role=''admin'' and p.approval_status=''approved'')) with check (exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role=''admin'' and p.approval_status=''approved''))',t);
 end loop;
end $$;
create policy approved_player_calendar_read on public.team_calendar_events for select to authenticated
 using (audience='everyone' and exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.approval_status='approved' and p.role in ('player','athlete')));
-- Retain existing category strings for compatibility with older app versions.
create function public.sync_exercise_library_category() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if tg_op='DELETE' then
  update public.exercise_library set category=null where lower(trim(category))=lower(trim(old.name));
  return old;
 end if;
 update public.exercise_library set category=new.name where lower(trim(category))=lower(trim(old.name));
 return new;
end $$;
revoke all on function public.sync_exercise_library_category() from public,anon,authenticated;
create trigger sync_exercise_library_category after update of name or delete on public.exercise_library_categories for each row execute function public.sync_exercise_library_category();
-- Restrict existing library policies to approved accounts.
drop policy "admin can modify exercises" on public.exercise_library;
drop policy "authenticated can read exercises" on public.exercise_library;
create policy approved_library_read on public.exercise_library for select to authenticated
 using(exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.approval_status='approved' and p.role in ('admin','player','athlete')));
create policy approved_library_admin on public.exercise_library for all to authenticated
 using(exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.approval_status='approved' and p.role='admin'))
 with check(exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.approval_status='approved' and p.role='admin'));
commit;
-- Follow-up: verify RLS including existing profile self-update protections, migrate
-- reviewed local drafts individually (never copy sample events), then wire shared CRUD.
-- Workout logging/completion migration intentionally separate, pending measurement-aware design.
