begin;

select plan(22);

-- Fixtures: two users, one artist, two songs (one published with audio), one job.
insert into auth.users (id, email) values
  ('a1000000-0000-0000-0000-000000000001', 'a@example.com'),
  ('a1000000-0000-0000-0000-000000000002', 'b@example.com')
on conflict (id) do nothing;

insert into public.artists (id, name, normalized_name)
values ('a1000000-0000-0000-0000-0000000000a1', 'Sauti Band', 'sauti band')
on conflict (id) do nothing;

insert into public.songs (id, title, normalized_title, primary_artist_id, duration_ms, recording_key, is_published) values
  ('a1000000-0000-0000-0000-0000000000c1', 'Tumaini', 'tumaini',
   'a1000000-0000-0000-0000-0000000000a1', 200000, 'stats-tumaini', true),
  ('a1000000-0000-0000-0000-0000000000c2', 'Draft Song', 'draft song',
   'a1000000-0000-0000-0000-0000000000a1', 180000, 'stats-draft', false)
on conflict do nothing;

insert into public.audio_assets (id, song_id, storage_key, format, codec, size_bytes, duration_ms,
  checksum_sha256, is_lossless, source_quality, status) values
  ('a1000000-0000-0000-0000-0000000000d1', 'a1000000-0000-0000-0000-0000000000c1',
   'audio/original/d1/stats-hash-1.mp3', 'mp3', 'mp3', 1000, 200000, 'stats-hash-1', false, 'standard', 'ready')
on conflict do nothing;

insert into public.song_audio_links (song_id, audio_asset_id) values
  ('a1000000-0000-0000-0000-0000000000c1', 'a1000000-0000-0000-0000-0000000000d1')
on conflict do nothing;

-- A completed job requested by user A, and a pending job requested by user A and B.
insert into public.acquisition_jobs (id, recording_key, status, source_url, source_metadata, song_id, audio_asset_id, error_code, created_at) values
  ('a1000000-0000-0000-0000-0000000000e1', 'stats-tumaini', 'completed', 'https://audius.co/sauti-band/tumaini',
   '{"title":"Tumaini","artist":"Sauti Band"}'::jsonb, 'a1000000-0000-0000-0000-0000000000c1',
   'a1000000-0000-0000-0000-0000000000d1', null, now() - interval '2 days'),
  ('a1000000-0000-0000-0000-0000000000e2', 'stats-missing', 'failed', 'https://audius.co/sauti-band/missing',
   '{"title":"Missing Song","artist":"Sauti Band"}'::jsonb, null, null, 'not_downloadable', now() - interval '1 day')
on conflict do nothing;

insert into public.acquisition_requests (id, job_id, user_id, source_metadata, created_at) values
  ('a1000000-0000-0000-0000-0000000000f1', 'a1000000-0000-0000-0000-0000000000e1',
   'a1000000-0000-0000-0000-000000000001', '{"title":"My Tumaini"}'::jsonb, now() - interval '2 days'),
  ('a1000000-0000-0000-0000-0000000000f2', 'a1000000-0000-0000-0000-0000000000e2',
   'a1000000-0000-0000-0000-000000000001', '{}'::jsonb, now() - interval '1 day'),
  ('a1000000-0000-0000-0000-0000000000f3', 'a1000000-0000-0000-0000-0000000000e2',
   'a1000000-0000-0000-0000-000000000002', '{}'::jsonb, now() - interval '1 day')
on conflict do nothing;

-- Listening history: user A listens to Tumaini twice, user B once, plus a draft song.
insert into public.listening_history (user_id, song_id, played_at, completed, ms_played) values
  ('a1000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-0000000000c1', now() - interval '3 days', true, 200000),
  ('a1000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-0000000000c1', now() - interval '1 day', false, 60000),
  ('a1000000-0000-0000-0000-000000000002', 'a1000000-0000-0000-0000-0000000000c1', now() - interval '1 day', true, 200000),
  ('a1000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-0000000000c2', now() - interval '1 day', true, 180000);

-- my_acquisition_requests as user A.
set local role authenticated;
set local request.jwt.claims = '{"sub":"a1000000-0000-0000-0000-000000000001","role":"authenticated"}';

select is(
  (select count(*)::int from public.my_acquisition_requests()),
  2, 'user A sees only their own two requests');
select is(
  (select title from public.my_acquisition_requests() where job_id = 'a1000000-0000-0000-0000-0000000000e1'),
  'Tumaini', 'completed request shows the job title');
select is(
  (select song_title from public.my_acquisition_requests() where job_id = 'a1000000-0000-0000-0000-0000000000e1'),
  'Tumaini', 'completed request shows the published song title');
select is(
  (select artist_name from public.my_acquisition_requests() where job_id = 'a1000000-0000-0000-0000-0000000000e1'),
  'Sauti Band', 'completed request shows the artist');
select is(
  (select song_id from public.my_acquisition_requests() where job_id = 'a1000000-0000-0000-0000-0000000000e1'),
  'a1000000-0000-0000-0000-0000000000c1'::uuid, 'completed request carries the song id');
select is(
  (select job_status from public.my_acquisition_requests() where job_id = 'a1000000-0000-0000-0000-0000000000e2'),
  'failed', 'failed request shows the job state');
select is(
  (select error_code from public.my_acquisition_requests() where job_id = 'a1000000-0000-0000-0000-0000000000e2'),
  'not_downloadable', 'failed request carries the error code');
select is(
  (select title from public.my_acquisition_requests() where job_id = 'a1000000-0000-0000-0000-0000000000e2'),
  'Missing Song', 'failed request falls back to the job metadata title');
select is(
  (select recording_key from public.my_acquisition_requests() where job_id = 'a1000000-0000-0000-0000-0000000000e2'),
  'stats-missing', 'request carries the recording key for a retry');
select is(
  (select count(*)::int from public.my_acquisition_requests() where job_id = 'a1000000-0000-0000-0000-0000000000e2'),
  1, 'shared job appears once for user A');
select is(
  (select count(*)::int from public.my_acquisition_requests(1)),
  1, 'limit caps the list');

-- listening_stats as user A.
select is(
  (select (public.listening_stats() ->> 'total_ms')::bigint),
  440000::bigint, 'total listening time counts only user A and published songs');
select is(
  (select (public.listening_stats() ->> 'total_plays')::int),
  3, 'total plays counts user A history in the window');
select is(
  (select (public.listening_stats() ->> 'completed_plays')::int),
  2, 'completed plays counted');
select is(
  (select (public.listening_stats() -> 'top_songs' -> 0 ->> 'title')),
  'Tumaini', 'top song is the most played');
select is(
  (select (public.listening_stats() -> 'top_songs' -> 0 ->> 'plays')::int),
  2, 'top song plays');
select is(
  (select (public.listening_stats() -> 'top_artists' -> 0 ->> 'artist_name')),
  'Sauti Band', 'top artist');
select is(
  (select count(*)::int from jsonb_array_elements(public.listening_stats() -> 'days')),
  2, 'plays per day has two days after the 1 day window is too small');
select is(
  (select (public.listening_stats(1) -> 'days') -> 0 ->> 'day'),
  to_char((now() - interval '1 day') at time zone 'UTC', 'YYYY-MM-DD'),
  'short window keeps rows from the last day');
select is(
  (select count(*)::int from jsonb_array_elements(public.listening_stats(1) -> 'top_songs')),
  1, 'draft songs are left out of the top songs');

-- User B sees only their own single request.
set local request.jwt.claims = '{"sub":"a1000000-0000-0000-0000-000000000002","role":"authenticated"}';
select is(
  (select count(*)::int from public.my_acquisition_requests()),
  1, 'user B sees only their own request');
select is(
  (select (public.listening_stats() ->> 'total_plays')::int),
  1, 'user B stats count only B history');

select * from finish();

rollback;
