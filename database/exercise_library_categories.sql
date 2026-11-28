-- Review and test on isolated database before applying.
begin;
alter table public.exercise_library add column if not exists description text;
alter table public.exercise_library add column if not exists video_url text;
create table public.exercise_library_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 100 and lower(trim(name)) <> 'uncategorized')
);
create unique index exercise_library_categories_name_key on public.exercise_library_categories(lower(trim(name)));
insert into public.exercise_library_categories(name)
select min(trim(category)) from public.exercise_library where nullif(trim(category),'') is not null and lower(trim(category)) <> 'uncategorized' group by lower(trim(category));
alter table public.exercise_library_categories enable row level security;
revoke all on public.exercise_library_categories from public, anon, authenticated;
grant select,insert,update,delete on public.exercise_library_categories to authenticated;
create policy library_categories_read on public.exercise_library_categories for select to authenticated using (exists(select 1 from public.profiles p where p.id=auth.uid() and p.approval_status='approved' and p.role in ('admin','player','athlete')));
create policy library_categories_admin on public.exercise_library_categories for all to authenticated using (exists(select 1 from public.profiles p where p.id=auth.uid() and p.approval_status='approved' and p.role='admin')) with check (exists(select 1 from public.profiles p where p.id=auth.uid() and p.approval_status='approved' and p.role='admin'));
-- Keep category changes atomic; existing exercise names and historical logs are untouched.
create function public.sync_exercise_library_category() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if tg_op='DELETE' then
  update public.exercise_library set category=null where lower(trim(category))=lower(trim(old.name));
  return old;
 end if;
 update public.exercise_library set category=new.name where lower(trim(category))=lower(trim(old.name));
 return new;
end; $$;
revoke all on function public.sync_exercise_library_category() from public,anon,authenticated;
create trigger sync_exercise_library_category after update of name or delete on public.exercise_library_categories for each row execute function public.sync_exercise_library_category();
commit;
