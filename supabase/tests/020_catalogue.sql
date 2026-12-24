begin;

select plan(12);

select has_table('public', 'song_audio_links', 'song_audio_links exists');

-- Catalogue writes happen as the service role (superuser here).
insert into public.artists (id, name, normalized_name)
values ('aaaaaaaa-0000-0000-0000-000000000001', 'Sauti Band', 'sauti band');

-- Remix, live and original recordings stay separate.
select lives_ok(
  $$ insert into public.songs (id, title, normalized_title, primary_artist_id, duration_ms, recording_key)
     values ('bbbbbbbb-0000-0000-0000-000000000001', 'Song', 'song',
             'aaaaaaaa-0000-0000-0000-000000000001', 200000, 'song-original') $$,
  'original recording insert succeeds');
select lives_ok(
  $$ insert into public.songs (id, title, normalized_title, primary_artist_id, duration_ms, recording_key)
     values ('bbbbbbbb-0000-0000-0000-000000000002', 'Song (Live)', 'song live',
             'aaaaaaaa-0000-0000-0000-000000000001', 240000, 'song-live') $$,
  'live recording with a different recording_key insert succeeds');
select throws_ok(
  $$ insert into public.songs (title, normalized_title, primary_artist_id, duration_ms, recording_key)
     values ('Song', 'song', 'aaaaaaaa-0000-0000-0000-000000000001', 200000, 'song-original') $$,
  '23505', 'duplicate recording_key is rejected');

-- Audio assets: unique checksum and the shared-link model.
insert into public.audio_assets (id, song_id, storage_key, format, codec, size_bytes, duration_ms,
  checksum_sha256, is_lossless, source_quality, status)
values ('cccccccc-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000001',
  'audio/original/cccccccc-0000-0000-0000-000000000001/hash1.mp3', 'mp3', 'mp3', 1234, 200000,
  'hash1', false, 'standard', 'ready');

select throws_ok(
  $$ insert into public.audio_assets (song_id, storage_key, format, codec, size_bytes, duration_ms,
       checksum_sha256, is_lossless, source_quality, status)
     values ('bbbbbbbb-0000-0000-0000-000000000002',
       'audio/original/cccccccc-0000-0000-0000-000000000001/hash1.mp3', 'mp3', 'mp3', 1234, 200000,
       'hash1', false, 'standard', 'ready') $$,
  '23505', 'duplicate checksum is rejected');

select lives_ok(
  $$ insert into public.song_audio_links (song_id, audio_asset_id)
     values ('bbbbbbbb-0000-0000-0000-000000000001', 'cccccccc-0000-0000-0000-000000000001') $$,
  'first song links to a ready asset');
select lives_ok(
  $$ insert into public.song_audio_links (song_id, audio_asset_id)
     values ('bbbbbbbb-0000-0000-0000-000000000002', 'cccccccc-0000-0000-0000-000000000001') $$,
  'second song links to the same ready asset');

insert into public.audio_assets (id, song_id, storage_key, format, codec, size_bytes, duration_ms,
  checksum_sha256, is_lossless, source_quality, status)
values ('cccccccc-0000-0000-0000-000000000002', 'bbbbbbbb-0000-0000-0000-000000000001',
  'audio/original/cccccccc-0000-0000-0000-000000000002/hash2.mp3', 'mp3', 'mp3', 2345, 200000,
  'hash2', false, 'standard', 'failed');

select throws_ok(
  $$ insert into public.song_audio_links (song_id, audio_asset_id)
     values ('bbbbbbbb-0000-0000-0000-000000000001', 'cccccccc-0000-0000-0000-000000000002') $$,
  '23514', 'linking an asset that is not ready is blocked');

-- Unpublished songs are hidden from authenticated users.
set local role authenticated;
set local request.jwt.claims = '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated"}';

select is((select count(*)::int from public.songs), 0, 'unpublished songs are hidden');

select throws_ok(
  $$ insert into public.songs (title, normalized_title, primary_artist_id, recording_key)
     values ('Sneaky', 'sneaky', 'aaaaaaaa-0000-0000-0000-000000000001', 'sneaky-key') $$,
  '42501', 'authenticated users cannot write the catalogue');

reset role;
update public.songs set is_published = true where id = 'bbbbbbbb-0000-0000-0000-000000000001';

set local role authenticated;
set local request.jwt.claims = '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated"}';

select is((select count(*)::int from public.songs), 1, 'published song is visible to authenticated users');
select is((select count(*)::int from public.audio_assets), 1, 'asset of a published song is visible');

select * from finish();

rollback;
