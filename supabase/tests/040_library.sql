begin;

select plan(14);

insert into auth.users (id, email) values
  ('c0000000-0000-0000-0000-000000000001', 'a@example.com'),
  ('c0000000-0000-0000-0000-000000000002', 'b@example.com')
on conflict (id) do nothing;

insert into public.artists (id, name, normalized_name)
values ('c0000000-0000-0000-0000-0000000000a1', 'Library Artist', 'library artist')
on conflict (id) do nothing;
insert into public.songs (id, title, normalized_title, primary_artist_id, recording_key)
values ('c0000000-0000-0000-0000-0000000000c1', 'Library Song', 'library song',
        'c0000000-0000-0000-0000-0000000000a1', 'library-song-key')
on conflict (id) do nothing;

-- User A creates a private playlist and adds a song.
set local role authenticated;
set local request.jwt.claims = '{"sub":"c0000000-0000-0000-0000-000000000001","role":"authenticated"}';

select lives_ok(
  $$ insert into public.playlists (id, owner_id, name)
     values ('d0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000001', 'My Mix') $$,
  'user A creates a playlist');
select lives_ok(
  $$ insert into public.playlist_songs (playlist_id, song_id, position, added_by)
     values ('d0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-0000000000c1', 0,
             'c0000000-0000-0000-0000-000000000001') $$,
  'user A adds a song to the playlist');

-- User B cannot see or change A's private library.
set local request.jwt.claims = '{"sub":"c0000000-0000-0000-0000-000000000002","role":"authenticated"}';

select is((select count(*)::int from public.playlists), 0, 'user B sees no playlists owned by A');

update public.playlists set name = 'x' where id = 'd0000000-0000-0000-0000-000000000001';
reset role;
select is(
  (select name from public.playlists where id = 'd0000000-0000-0000-0000-000000000001'),
  'My Mix', 'user B cannot update A''s playlist');

set local role authenticated;
set local request.jwt.claims = '{"sub":"c0000000-0000-0000-0000-000000000002","role":"authenticated"}';

select throws_ok(
  $$ insert into public.favorites (user_id, item_type, item_id)
     values ('c0000000-0000-0000-0000-000000000001', 'song', 'c0000000-0000-0000-0000-0000000000c1') $$,
  '42501', 'user B cannot insert a favourite for A');

delete from public.playlist_songs where playlist_id = 'd0000000-0000-0000-0000-000000000001';
reset role;
select is(
  (select count(*)::int from public.playlist_songs where playlist_id = 'd0000000-0000-0000-0000-000000000001'),
  1, 'user B cannot delete A''s playlist songs');

set local role authenticated;
set local request.jwt.claims = '{"sub":"c0000000-0000-0000-0000-000000000002","role":"authenticated"}';

select throws_ok(
  $$ insert into public.playlist_songs (playlist_id, song_id, position, added_by)
     values ('d0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-0000000000c1', 1,
             'c0000000-0000-0000-0000-000000000002') $$,
  '42501', 'user B cannot add a song to A''s private playlist');

-- Favourite twice with on conflict do nothing.
select lives_ok(
  $$ insert into public.favorites (user_id, item_type, item_id)
     values ('c0000000-0000-0000-0000-000000000002', 'song', 'c0000000-0000-0000-0000-0000000000c1')
     on conflict do nothing;
     insert into public.favorites (user_id, item_type, item_id)
     values ('c0000000-0000-0000-0000-000000000002', 'song', 'c0000000-0000-0000-0000-0000000000c1')
     on conflict do nothing $$,
  'favouriting the same song twice does not raise an error');
select is((select count(*)::int from public.favorites), 1, 'duplicate favourite leaves one row');

-- User A sees only own playlist; B's favourites stay private to B.
set local request.jwt.claims = '{"sub":"c0000000-0000-0000-0000-000000000001","role":"authenticated"}';
select is((select count(*)::int from public.playlists), 1, 'user A sees own playlist');
select is((select count(*)::int from public.favorites), 0, 'user A cannot see B''s favourites');

-- A public playlist is readable by B, but B still cannot update it.
reset role;
update public.playlists set is_public = true where id = 'd0000000-0000-0000-0000-000000000001';
set local role authenticated;
set local request.jwt.claims = '{"sub":"c0000000-0000-0000-0000-000000000002","role":"authenticated"}';
select is((select count(*)::int from public.playlists), 1, 'user B can read a public playlist');

update public.playlists set name = 'hijacked' where id = 'd0000000-0000-0000-0000-000000000001';
reset role;
select is(
  (select name from public.playlists where id = 'd0000000-0000-0000-0000-000000000001'),
  'My Mix', 'user B cannot update a public playlist owned by A');

set local role authenticated;
set local request.jwt.claims = '{"sub":"c0000000-0000-0000-0000-000000000002","role":"authenticated"}';
select throws_ok(
  $$ insert into public.downloads (user_id, song_id, status)
     values ('c0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-0000000000c1', 'pending') $$,
  '42501', 'user B cannot insert a download for A');

select * from finish();

rollback;
