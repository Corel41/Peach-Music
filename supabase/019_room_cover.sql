-- 019 (07/12): a live room's background picture, chosen by the host on the Live tab: a song cover, a playlist
-- cover, or a photo from the phone (uploaded to the profiles bucket, in the host's own folder). Empty = the cover of
-- the song playing, as before. Like every other room write it goes through a security definer function.
alter table public.rooms add column if not exists cover_url text
  check (cover_url is null or (char_length(cover_url) <= 1000 and cover_url ~ '^https://'));

create or replace function public.set_room_cover(p_room uuid, p_url text)
returns void language plpgsql volatile security definer set search_path = public as $$
begin
  update public.rooms set cover_url = nullif(p_url, '')
  where id = p_room and host_id = auth.uid() and ended_at is null;
end $$;

revoke all on function public.set_room_cover(uuid, text) from public, anon;
grant execute on function public.set_room_cover(uuid, text) to authenticated;
