-- ============================================================
-- ZYX 026: Library backups are written less often (2026-12-23, applied)
-- Every song played made each phone send its whole library again: 46,000 writes in 3.5 days, 82% of everything the
-- database wrote. Within 30 minutes of the last saved copy, an update that differs only in the listening history (and the
-- songs it names) or the theme is skipped; the request still succeeds. Playlists, liked songs, saved items and the
-- collection are saved at once, as before. Works for every app version, stable included.
-- Rows with a "native" part are written by a client that is not in this repo and are left alone.
-- To undo: drop trigger limit_library_backup on public.library_backups; drop function public.limit_library_backup();
-- ============================================================

create or replace function public.limit_library_backup() returns trigger
language plpgsql set search_path = '' as $$
declare
  o jsonb;
  n jsonb;
begin
  if old.updated_at > now() - interval '30 minutes' and old.updated_at <= now() then
    o := old.data;
    n := new.data;
    if not (o ? 'native') and not (n ? 'native')
       and (n - 'history' - 'tracks' - 'theme') = (o - 'history' - 'tracks' - 'theme') then
      return null; -- the saved copy stays; the request still succeeds
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;
revoke all on function public.limit_library_backup() from public, anon, authenticated;
drop trigger if exists limit_library_backup on public.library_backups;
create trigger limit_library_backup before update on public.library_backups
  for each row execute function public.limit_library_backup();
