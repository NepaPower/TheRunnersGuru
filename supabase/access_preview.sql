-- ─── 7-day preview: who can use Fueling / Crew Plan editing, and until when ───
--
-- Hand-run in the Supabase SQL Editor (there is no migrations folder). Safe to
-- run BEFORE the app version that reads it is deployed — and the app fails
-- OPEN (no limit) if this table is missing or can't be read, so a missed step
-- never locks anyone out.
--
-- Design:
--   * One row per user in `access_grants`. `access_until` is when the free
--     preview ends; `is_admin` accounts never expire.
--   * Users can READ their own row but have NO insert/update/delete policy, so
--     nobody can extend their own preview or make themselves an admin. Only
--     the SQL Editor / service role (which bypass RLS) can change a row.
--   * New signups get 7 days from the moment they register (trigger below).
--   * `access_requests` is the "request more time" inbox: a user may insert a
--     pending request for themselves and read their own; the owner reads and
--     answers them in the Table Editor.
--
-- The two ADMIN emails are NOT in this file (the repo is public). Run the
-- "make admins" statement from chat, once, after this script.

-- 1. The grants table -------------------------------------------------------
create table if not exists public.access_grants (
  user_id uuid primary key references auth.users(id) on delete cascade,
  is_admin boolean not null default false,
  -- null = no expiry (admins, or anyone the owner has opened up for good).
  access_until timestamptz,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.access_grants enable row level security;

drop policy if exists "access grants are readable by their owner" on public.access_grants;
create policy "access grants are readable by their owner"
  on public.access_grants for select
  using (auth.uid() = user_id);
-- (deliberately no insert / update / delete policy)

-- 2. New signups: 7 days from registration ------------------------------------
create or replace function public.handle_new_user_access()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.access_grants (user_id, access_until)
  values (new.id, now() + interval '7 days')
  on conflict (user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_access on auth.users;
create trigger on_auth_user_created_access
  after insert on auth.users
  for each row execute procedure public.handle_new_user_access();

-- 3. Everyone who already has an account: the 7 days start TOMORROW ---------
-- Run on 2026-12-21 (US Eastern). Tomorrow is 2026-12-22, so the preview runs
-- through the end of 2026-12-28 and the lock starts at 2026-12-29 00:00 Eastern.
-- Re-running is harmless (existing rows are left alone).
insert into public.access_grants (user_id, access_until)
select u.id, timestamptz '2026-12-29 00:00:00-05'
from auth.users u
on conflict (user_id) do nothing;

-- 4. "Request more time" inbox ------------------------------------------------
create table if not exists public.access_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  email text,
  name text,
  reason text not null,
  note text,
  status text not null default 'pending',
  created_at timestamptz not null default now()
);

alter table public.access_requests enable row level security;

drop policy if exists "access requests are readable by their sender" on public.access_requests;
create policy "access requests are readable by their sender"
  on public.access_requests for select
  using (auth.uid() = user_id);

drop policy if exists "access requests are insertable by their sender" on public.access_requests;
create policy "access requests are insertable by their sender"
  on public.access_requests for insert
  with check (auth.uid() = user_id and status = 'pending');
-- (no update / delete policy: the owner answers requests in the Table Editor)

-- Verify (each should return what the comment says):
--   select count(*) from public.access_grants;                     -- = number of accounts
--   select count(*) from public.access_grants where access_until = timestamptz '2026-12-29 00:00:00-05';
--   select polname from pg_policy where polrelid = 'public.access_grants'::regclass;  -- only the select policy
