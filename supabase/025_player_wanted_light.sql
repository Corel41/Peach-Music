-- 13/12/2026: refresh_player_wanted() read every device log of the last 3 days (225 MB of text) every 30 minutes.
-- On 13/12 one run took 270 s and the whole project answered 504 from 08:05 to 09:28 (Vietnam time).
-- Now the player ids are taken from a log once, when that log is saved, and kept in a small table.
-- The cron job only counts that small table. player_wanted keeps the same columns and meaning.

create table if not exists public.player_wanted_seen (
  player_id text not null,
  device_id text not null,
  last_seen timestamptz not null default now(),
  primary key (player_id, device_id)
);
create index if not exists player_wanted_seen_last_seen on public.player_wanted_seen (last_seen);
alter table public.player_wanted_seen enable row level security; -- no policy: only the functions below touch it

create or replace function public.note_player_wanted() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  if position('ready-made player' in new.content) > 0 then
    insert into public.player_wanted_seen (player_id, device_id, last_seen)
    select distinct m[1], new.device_id, now()
    from regexp_matches(new.content, 'ready-made player "([0-9a-f]{8})" on the server \(404\)', 'g') as m
    on conflict (player_id, device_id) do update set last_seen = excluded.last_seen;
  end if;
  return new;
end $$;
revoke all on function public.note_player_wanted() from public, anon, authenticated;

drop trigger if exists device_logs_player_wanted on public.device_logs;
create trigger device_logs_player_wanted
  after insert or update of content on public.device_logs
  for each row execute function public.note_player_wanted();

-- (the logs already stored were read once, in small batches, before the function below replaced the old one)

create or replace function public.refresh_player_wanted() returns void
language plpgsql security definer set search_path to 'public' as $$
begin
  perform set_config('statement_timeout', '20s', true); -- a bad run stops itself instead of holding the database
  delete from public.player_wanted_seen where last_seen < now() - interval '3 days';
  delete from public.player_wanted where true;
  insert into public.player_wanted (player_id, devices, last_seen)
  select player_id, count(*)::int, now()
  from public.player_wanted_seen
  group by player_id
  order by 2 desc
  limit 30;
end $$;
