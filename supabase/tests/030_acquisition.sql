begin;

select plan(22);

-- Users
insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-000000000001', 'a@example.com'),
  ('b0000000-0000-0000-0000-000000000002', 'b@example.com')
on conflict (id) do nothing;

-- Provider seed
select is(
  (select config -> 'allowed_hosts' from public.acquisition_providers where slug = 'audius'),
  '["audius.co", "www.audius.co"]'::jsonb, 'audius provider is seeded with allowed hosts');
select is(
  (select is_enabled from public.acquisition_providers where slug = 'audius'),
  false, 'audius provider is disabled by default');

-- User A requests key-1.
set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","role":"authenticated"}';
select is(
  (select is_new_job from public.request_acquisition('https://audius.co/artist/track', '{}'::jsonb, 'key-1')),
  true, 'first request creates a new job');

-- User B requests the same recording.
set local request.jwt.claims = '{"sub":"b0000000-0000-0000-0000-000000000002","role":"authenticated"}';
select is(
  (select is_new_job from public.request_acquisition('https://audius.co/artist/track', '{}'::jsonb, 'key-1')),
  false, 'second request for the same recording joins the active job');

-- User A asks again.
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","role":"authenticated"}';
select is(
  (select is_new_job from public.request_acquisition('https://audius.co/artist/track', '{}'::jsonb, 'key-1')),
  false, 'repeat request is idempotent');
select is(
  (select job_id from public.request_acquisition('https://audius.co/artist/track', '{}'::jsonb, 'key-1')),
  (select id from public.acquisition_jobs where recording_key = 'key-1'),
  'repeat request returns the active job id');

-- A different recording key gets a different job.
select is(
  (select is_new_job from public.request_acquisition('https://audius.co/artist/other', '{}'::jsonb, 'key-2')),
  true, 'different recording key creates a new job');

reset role;

select is(
  (select count(*)::int from public.acquisition_jobs where recording_key = 'key-1'),
  1, 'concurrent requests share one job');
select is(
  (select count(*)::int from public.acquisition_requests r
     join public.acquisition_jobs j on j.id = r.job_id where j.recording_key = 'key-1'),
  2, 'both users have a request row on the job');
select is(
  (select count(distinct job_id)::int from public.acquisition_requests),
  2, 'key-1 and key-2 requests point at different jobs');

-- Completed recording returns the existing song.
update public.acquisition_jobs set status = 'completed', completed_at = now()
 where recording_key = 'key-1';
insert into public.artists (id, name, normalized_name)
values ('a0000000-0000-0000-0000-0000000000a1', 'Sauti Band', 'sauti band')
on conflict (id) do nothing;
insert into public.songs (id, title, normalized_title, primary_artist_id, recording_key, is_published)
values ('a0000000-0000-0000-0000-0000000000c1', 'Tumaini', 'tumaini',
        'a0000000-0000-0000-0000-0000000000a1', 'key-1', true)
on conflict (id) do nothing;

set local role authenticated;
set local request.jwt.claims = '{"sub":"a0000000-0000-0000-0000-000000000001","role":"authenticated"}';
select is(
  (select song_id from public.request_acquisition('https://audius.co/artist/track', '{}'::jsonb, 'key-1')),
  'a0000000-0000-0000-0000-0000000000c1'::uuid, 'completed recording returns the existing song');
select is(
  (select job_status from public.request_acquisition('https://audius.co/artist/track', '{}'::jsonb, 'key-1')),
  'completed', 'completed recording returns job_status completed');
select is(
  (select is_new_job from public.request_acquisition('https://audius.co/artist/track', '{}'::jsonb, 'key-1')),
  false, 'completed recording does not create a new job');

-- Anon cannot call the RPC.
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select throws_ok(
  $$ select * from public.request_acquisition('https://audius.co/x', '{}'::jsonb, 'key-anon') $$,
  '42501', 'anon cannot call request_acquisition');

reset role;

select is(
  (select count(*)::int from public.acquisition_jobs where recording_key = 'key-1'),
  1, 'completed recording adds no new job row');

-- State check constraint.
select throws_ok(
  $$ update public.acquisition_jobs set status = 'bogus' where recording_key = 'key-1' $$,
  '23514', 'invalid job status is rejected');

-- advance_acquisition_job only moves from the expected status.
update public.acquisition_jobs set status = 'received' where recording_key = 'key-2';
set local role service_role;
select is(
  public.advance_acquisition_job((select id from public.acquisition_jobs where recording_key = 'key-2'),
    'pending', 'uploading', '{}'::jsonb),
  false, 'advance returns false when the current status differs');
select is(
  public.advance_acquisition_job((select id from public.acquisition_jobs where recording_key = 'key-2'),
    'received', 'validating', '{}'::jsonb),
  true, 'advance returns true for the expected status');
select is(
  (select status from public.acquisition_jobs where recording_key = 'key-2'),
  'validating', 'advance sets the new status');

-- Exclusive claim: two workers get two different pending jobs.
update public.acquisition_jobs set status = 'completed' where recording_key = 'key-2';
insert into public.acquisition_jobs (recording_key, status) values ('claim-1', 'pending'), ('claim-2', 'pending');
select is(
  (select count(distinct id)::int from (
     select id from public.claim_acquisition_job('worker-a')
     union all
     select id from public.claim_acquisition_job('worker-b')) c),
  2, 'two workers claim two different jobs');
select is(
  (select count(*)::int from public.claim_acquisition_job('worker-c')),
  0, 'no job is claimed twice');

reset role;
select is(
  (select count(*)::int from public.acquisition_jobs where status = 'pending' and claimed_by is null),
  0, 'no unclaimed pending job remains');

select * from finish();

rollback;
