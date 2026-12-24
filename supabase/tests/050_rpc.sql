begin;

select plan(25);

-- Fixtures: two recordings by one artist, one unpublished song, one song without audio.
insert into auth.users (id, email) values
  ('e0000000-0000-0000-0000-000000000001', 'a@example.com'),
  ('e0000000-0000-0000-0000-000000000002', 'b@example.com')
on conflict (id) do nothing;

insert into public.artists (id, name, normalized_name)
values ('e0000000-0000-0000-0000-0000000000a1', 'Sauti Band', 'sauti band')
on conflict (id) do nothing;

insert into public.songs (id, title, normalized_title, primary_artist_id, duration_ms, recording_key, is_published) values
  ('e0000000-0000-0000-0000-0000000000c1', 'Tumaini', 'tumaini',
   'e0000000-0000-0000-0000-0000000000a1', 200000, 'rpc-tumaini', true),
  ('e0000000-0000-0000-0000-0000000000c2', 'Tumaini (Live)', 'tumaini live',
   'e0000000-0000-0000-0000-0000000000a1', 240000, 'rpc-tumaini-live', true),
  ('e0000000-0000-0000-0000-0000000000c3', 'Hidden', 'hidden',
   'e0000000-0000-0000-0000-0000000000a1', 180000, 'rpc-hidden', false),
  ('e0000000-0000-0000-0000-0000000000c4', 'Draft', 'draft',
   'e0000000-0000-0000-0000-0000000000a1', 190000, 'rpc-draft', true)
on conflict do nothing;

insert into public.audio_assets (id, song_id, storage_key, format, codec, size_bytes, duration_ms,
  checksum_sha256, is_lossless, source_quality, status) values
  ('e0000000-0000-0000-0000-0000000000d1', 'e0000000-0000-0000-0000-0000000000c1',
   'audio/original/d1/rpc-hash-1.mp3', 'mp3', 'mp3', 1000, 200000, 'rpc-hash-1', false, 'standard', 'ready'),
  ('e0000000-0000-0000-0000-0000000000d2', 'e0000000-0000-0000-0000-0000000000c2',
   'audio/original/d2/rpc-hash-2.mp3', 'mp3', 'mp3', 1000, 240000, 'rpc-hash-2', false, 'standard', 'ready'),
  ('e0000000-0000-0000-0000-0000000000d3', 'e0000000-0000-0000-0000-0000000000c3',
   'audio/original/d3/rpc-hash-3.mp3', 'mp3', 'mp3', 1000, 180000, 'rpc-hash-3', false, 'standard', 'ready')
on conflict do nothing;

insert into public.song_audio_links (song_id, audio_asset_id) values
  ('e0000000-0000-0000-0000-0000000000c1', 'e0000000-0000-0000-0000-0000000000d1'),
  ('e0000000-0000-0000-0000-0000000000c2', 'e0000000-0000-0000-0000-0000000000d2'),
  ('e0000000-0000-0000-0000-0000000000c3', 'e0000000-0000-0000-0000-0000000000d3')
on conflict do nothing;

-- Search as an authenticated user.
set local role authenticated;
set local request.jwt.claims = '{"sub":"e0000000-0000-0000-0000-000000000001","role":"authenticated"}';

select is((select count(*)::int from public.search_catalogue('tumaini')), 2, 'search finds the recording and its live version');
select is((select count(*)::int from public.search_catalogue('tumai')), 2, 'partial query finds both recordings');
select is((select count(*)::int from public.search_catalogue('')), 0, 'empty query returns nothing');
select is((select count(*)::int from public.search_catalogue('   ')), 0, 'blank query returns nothing');
select is((select count(*)::int from public.search_catalogue('hidden')), 0, 'unpublished song is not returned');
select is((select count(*)::int from public.search_catalogue('draft')), 0, 'song without a ready asset is not returned');
select is(
  (select artist_name from public.search_catalogue('tumaini') order by title limit 1),
  'Sauti Band', 'search returns the artist name');

-- Publish via the service role RPC.
reset role;
insert into public.acquisition_jobs (id, recording_key, status, source_url) values
  ('f0000000-0000-0000-0000-000000000001', 'publish-key-1', 'submitted', 'https://audius.co/artist/one'),
  ('f0000000-0000-0000-0000-000000000002', 'publish-key-2', 'submitted', 'https://audius.co/artist/two')
on conflict (id) do nothing;
insert into public.acquisition_requests (job_id, user_id) values
  ('f0000000-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-000000000001'),
  ('f0000000-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-000000000002')
on conflict do nothing;

-- An authenticated user cannot call the publish RPC.
set local role authenticated;
set local request.jwt.claims = '{"sub":"e0000000-0000-0000-0000-000000000001","role":"authenticated"}';
select throws_ok(
  $$ select public.publish_acquired_song('f0000000-0000-0000-0000-000000000001'::uuid,
       '{"title":"x","recording_key":"x"}'::jsonb, '{}'::jsonb, '[]'::jsonb) $$,
  '42501', 'authenticated user cannot call publish_acquired_song');

reset role;
set local role service_role;
select lives_ok(
  $$ select public.publish_acquired_song(
       'f0000000-0000-0000-0000-000000000001',
       '{"title":"New Song","normalized_title":"new song","artist_name":"Sauti Band",
         "normalized_artist_name":"sauti band","recording_key":"publish-key-1",
         "duration_ms":210000}'::jsonb,
       '{"storage_key":"audio/original/pub1/pub-hash-1.mp3","format":"mp3","codec":"mp3",
         "size_bytes":2048,"duration_ms":210000,"checksum_sha256":"pub-hash-1",
         "is_lossless":false,"source_quality":"standard","status":"ready"}'::jsonb,
       '[]'::jsonb) $$,
  'publish_acquired_song succeeds for the service role');

reset role;
select is(
  (select count(*)::int from public.songs where recording_key = 'publish-key-1'),
  1, 'publish inserts one song');
select is(
  (select count(*)::int from public.audio_assets where checksum_sha256 = 'pub-hash-1'),
  1, 'publish inserts one asset');
select is(
  (select count(*)::int from public.song_audio_links l
     join public.songs s on s.id = l.song_id
     join public.audio_assets a on a.id = l.audio_asset_id
    where s.recording_key = 'publish-key-1' and a.checksum_sha256 = 'pub-hash-1'),
  1, 'publish links the song to the asset');
select is(
  (select status from public.acquisition_jobs where id = 'f0000000-0000-0000-0000-000000000001'),
  'completed', 'publish marks the job completed');
select is(
  (select s.id = j.song_id from public.acquisition_jobs j
     join public.songs s on s.recording_key = 'publish-key-1'
    where j.id = 'f0000000-0000-0000-0000-000000000001'),
  true, 'publish stores song_id on the job');
select is(
  (select count(*)::int from public.acquisition_requests
    where job_id = 'f0000000-0000-0000-0000-000000000001' and notified_at is not null),
  2, 'both requesters are notified');
select is(
  (select is_published from public.songs where recording_key = 'publish-key-1'),
  true, 'published song is marked published');

-- Second song with byte-identical audio reuses the asset.
set local role service_role;
select lives_ok(
  $$ select public.publish_acquired_song(
       'f0000000-0000-0000-0000-000000000002',
       '{"title":"New Song (Reprise)","normalized_title":"new song reprise","artist_name":"Sauti Band",
         "normalized_artist_name":"sauti band","recording_key":"publish-key-2",
         "duration_ms":210000}'::jsonb,
       '{"storage_key":"audio/original/pub1/pub-hash-1.mp3","format":"mp3","codec":"mp3",
         "size_bytes":2048,"duration_ms":210000,"checksum_sha256":"pub-hash-1",
         "is_lossless":false,"source_quality":"standard","status":"ready"}'::jsonb,
       '[]'::jsonb) $$,
  'publish succeeds for a second song with the same audio');

reset role;
select is(
  (select count(*)::int from public.audio_assets where checksum_sha256 = 'pub-hash-1'),
  1, 'duplicate checksum reuses the asset');
select is(
  (select count(*)::int from public.song_audio_links l
     join public.audio_assets a on a.id = l.audio_asset_id
    where a.checksum_sha256 = 'pub-hash-1'),
  2, 'both songs link to the shared asset');
select is(
  (select is_published from public.songs where recording_key = 'publish-key-2'),
  true, 'second song is published');
select is(
  (select status from public.acquisition_jobs where id = 'f0000000-0000-0000-0000-000000000002'),
  'completed', 'second job is completed');
select is(
  (select s.primary_artist_id from public.songs s where s.recording_key = 'publish-key-1')
  = (select a.id from public.artists a where a.normalized_name = 'sauti band' order by a.created_at limit 1),
  true, 'publish reuses an existing artist with the same normalized name');

-- record_listening
set local role authenticated;
set local request.jwt.claims = '{"sub":"e0000000-0000-0000-0000-000000000001","role":"authenticated"}';
select lives_ok(
  $$ select public.record_listening('e0000000-0000-0000-0000-0000000000c1', 120000, true) $$,
  'record_listening writes history for a visible song');
reset role;
select is(
  (select count(*)::int from public.listening_history
    where user_id = 'e0000000-0000-0000-0000-000000000001' and completed = true and ms_played = 120000),
  1, 'listening history row is stored');

set local role authenticated;
set local request.jwt.claims = '{"sub":"e0000000-0000-0000-0000-000000000001","role":"authenticated"}';
select throws_ok(
  $$ select public.record_listening('e0000000-0000-0000-0000-0000000000c3', 1000, false) $$,
  '42501', 'record_listening rejects an unpublished song');

select * from finish();

rollback;
