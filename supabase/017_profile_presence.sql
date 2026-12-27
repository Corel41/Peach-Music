-- ============================================================
-- ZYX 017: profile card (redesign 07/12) — Mutuals and Listening now
-- Additive only: one new table, one new function. Safe to run more than once.
-- ============================================================

-- 1) Mutuals: how many people both I and p_user follow. 0 for a guest (no account)
create or replace function public.mutual_count(p_user uuid)
returns int
language sql
stable
security invoker -- follows is readable by everyone, no extra rights needed
set search_path = public
as $$
  select case when auth.uid() is null then 0 else (
    select count(*)::int
    from public.follows a
    join public.follows b on b.followee = a.followee
    where a.follower = auth.uid() and b.follower = p_user
      and a.followee <> p_user and a.followee <> auth.uid()
  ) end;
$$;
revoke all on function public.mutual_count(uuid) from public;
grant execute on function public.mutual_count(uuid) to anon, authenticated;

-- 2) Listening now: one row per user with the song they play right now. The app writes it when the song changes
--    (only if the user's "Show what I'm listening to" is on) and deletes it when the switch is turned off.
--    Readers only see rows updated in the last 10 minutes.
create table if not exists public.listening_now (
  user_id uuid primary key default auth.uid() references public.profiles (id) on delete cascade,
  track_id text not null check (char_length(track_id) <= 64),
  title text not null check (char_length(title) <= 200),
  artist text not null default '' check (char_length(artist) <= 200),
  thumb text check (thumb is null or char_length(thumb) <= 600),
  updated_at timestamptz not null default now()
);
alter table public.listening_now enable row level security;
drop policy if exists "listening: recent rows are public" on public.listening_now;
create policy "listening: recent rows are public" on public.listening_now for select
  using (updated_at > now() - interval '10 minutes' or user_id = auth.uid());
drop policy if exists "listening: own row insert" on public.listening_now;
create policy "listening: own row insert" on public.listening_now for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "listening: own row update" on public.listening_now;
create policy "listening: own row update" on public.listening_now for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "listening: own row delete" on public.listening_now;
create policy "listening: own row delete" on public.listening_now for delete to authenticated using (user_id = auth.uid());
grant select on public.listening_now to anon, authenticated;
grant insert (track_id, title, artist, thumb, updated_at), update (track_id, title, artist, thumb, updated_at), delete on public.listening_now to authenticated;
