begin;

select plan(15);

-- Users: one admin, one regular user.
insert into auth.users (id, email) values
  ('e1000000-0000-0000-0000-000000000001', 'admin@example.com'),
  ('e1000000-0000-0000-0000-000000000002', 'user@example.com')
on conflict (id) do nothing;

insert into public.admin_roles (user_id, role)
values ('e1000000-0000-0000-0000-000000000001', 'owner')
on conflict (user_id) do nothing;

-- Jobs in different states.
insert into public.acquisition_jobs
  (id, recording_key, status, metadata, retry_count, max_retries, claimed_by, claimed_at, error_code, error_detail)
values
  ('e0000000-0000-0000-0000-000000000001', 'rk-admin-1', 'failed',
   '{"progress":"uploaded"}'::jsonb, 1, 3, 'worker-1', now(), 'upload_failed', 'R2 timeout'),
  ('e0000000-0000-0000-0000-000000000002', 'rk-admin-2', 'failed',
   '{"progress":"validated"}'::jsonb, 0, 3, 'worker-1', now(), 'processing_failed', 'ffmpeg error'),
  ('e0000000-0000-0000-0000-000000000003', 'rk-admin-3', 'failed',
   '{}'::jsonb, 0, 3, 'worker-1', now(), 'provider_unavailable', 'no audio'),
  ('e0000000-0000-0000-0000-000000000004', 'rk-admin-4', 'completed',
   '{"progress":"uploaded"}'::jsonb, 0, 3, null, null, null, null),
  ('e0000000-0000-0000-0000-000000000005', 'rk-admin-5', 'failed',
   '{"progress":"uploaded"}'::jsonb, 3, 3, 'worker-1', now(), 'upload_failed', 'gave up')
on conflict (id) do nothing;

-- 1. Non-admin call fails with 42501.
set local role authenticated;
set local request.jwt.claims = '{"sub":"e1000000-0000-0000-0000-000000000002","role":"authenticated"}';
select throws_ok(
  $$ select public.retry_acquisition_job('e0000000-0000-0000-0000-000000000001') $$,
  '42501', 'non-admin call fails with 42501');

-- Admin calls.
set local request.jwt.claims = '{"sub":"e1000000-0000-0000-0000-000000000001","role":"authenticated"}';

-- 2-6. Failed job with progress "uploading" returns to uploading, claim and error cleared.
select ok(
  public.retry_acquisition_job('e0000000-0000-0000-0000-000000000001'),
  'admin retry of a failed job with progress uploaded succeeds');

reset role;
select is(
  (select status from public.acquisition_jobs where id = 'e0000000-0000-0000-0000-000000000001'),
  'uploading', 'job returns to the last completed stage status (uploading)');
select is(
  (select claimed_by from public.acquisition_jobs where id = 'e0000000-0000-0000-0000-000000000001'),
  null::text, 'claimed_by is cleared');
select is(
  (select claimed_at from public.acquisition_jobs where id = 'e0000000-0000-0000-0000-000000000001'),
  null::timestamptz, 'claimed_at is cleared');
select is(
  (select error_code from public.acquisition_jobs where id = 'e0000000-0000-0000-0000-000000000001'),
  null::text, 'error_code is cleared');

-- 7. Progress "validated" maps to processing.
set local role authenticated;
set local request.jwt.claims = '{"sub":"e1000000-0000-0000-0000-000000000001","role":"authenticated"}';
select ok(
  public.retry_acquisition_job('e0000000-0000-0000-0000-000000000002'),
  'admin retry of a failed job with progress validated succeeds');
reset role;
select is(
  (select status from public.acquisition_jobs where id = 'e0000000-0000-0000-0000-000000000002'),
  'processing', 'validated progress resumes at processing');

-- 8. No recorded progress restarts at pending.
set local role authenticated;
set local request.jwt.claims = '{"sub":"e1000000-0000-0000-0000-000000000001","role":"authenticated"}';
select ok(
  public.retry_acquisition_job('e0000000-0000-0000-0000-000000000003'),
  'admin retry of a failed job without progress succeeds');
reset role;
select is(
  (select status from public.acquisition_jobs where id = 'e0000000-0000-0000-0000-000000000003'),
  'pending', 'job without progress restarts at pending');

-- 9. Completed job returns false and stays completed.
set local role authenticated;
set local request.jwt.claims = '{"sub":"e1000000-0000-0000-0000-000000000001","role":"authenticated"}';
select is(
  public.retry_acquisition_job('e0000000-0000-0000-0000-000000000004'),
  false, 'retry of a completed job returns false');
reset role;
select is(
  (select status from public.acquisition_jobs where id = 'e0000000-0000-0000-0000-000000000004'),
  'completed', 'completed job is not changed');

-- 10. Failed job at max retries returns false.
set local role authenticated;
set local request.jwt.claims = '{"sub":"e1000000-0000-0000-0000-000000000001","role":"authenticated"}';
select is(
  public.retry_acquisition_job('e0000000-0000-0000-0000-000000000005'),
  false, 'retry of a failed job at max retries returns false');
reset role;
select is(
  (select status from public.acquisition_jobs where id = 'e0000000-0000-0000-0000-000000000005'),
  'failed', 'job at max retries stays failed');

-- 11. Unknown job returns false.
select is(
  (select public.retry_acquisition_job('e0000000-0000-0000-0000-0000000000ff')),
  false, 'unknown job returns false');

select * from finish();
rollback;
