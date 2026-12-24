-- Task 4: acquisition jobs, requests and deduplicated job RPCs.

create table public.acquisition_providers (
  slug text primary key,
  display_name text not null,
  is_enabled boolean not null default false,
  config jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.acquisition_providers (slug, display_name, is_enabled, config)
values ('audius', 'Audius', false, '{"allowed_hosts":["audius.co","www.audius.co"]}'::jsonb)
on conflict (slug) do nothing;

create table public.acquisition_jobs (
  id uuid primary key default gen_random_uuid(),
  recording_key text not null,
  status text not null default 'pending'
    check (status in ('pending', 'submitted', 'acquiring', 'received', 'validating',
                      'processing', 'uploading', 'registering', 'completed', 'failed')),
  provider_slug text references public.acquisition_providers (slug),
  source_url text,
  source_metadata jsonb not null default '{}'::jsonb,
  song_id uuid references public.songs (id),
  audio_asset_id uuid references public.audio_assets (id),
  metadata jsonb not null default '{}'::jsonb,
  provider_job_id text,
  retry_count int not null default 0,
  max_retries int not null default 3,
  error_code text,
  error_detail text,
  claimed_by text,
  claimed_at timestamptz,
  submitted_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- One active job per recording. Completed and failed jobs stay as history.
create unique index acquisition_jobs_active_uq
  on public.acquisition_jobs (recording_key)
  where status not in ('completed', 'failed');

create index acquisition_jobs_status_created_idx on public.acquisition_jobs (status, created_at);
create index acquisition_jobs_claimed_idx on public.acquisition_jobs (claimed_by, claimed_at);

create trigger acquisition_jobs_touch_updated_at
  before update on public.acquisition_jobs
  for each row execute function public.touch_updated_at();

create table public.acquisition_requests (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.acquisition_jobs (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  source_metadata jsonb not null default '{}'::jsonb,
  notified_at timestamptz,
  created_at timestamptz not null default now(),
  unique (job_id, user_id)
);

create index acquisition_requests_user_idx on public.acquisition_requests (user_id, created_at desc);

create table public.processing_jobs (
  id uuid primary key default gen_random_uuid(),
  acquisition_job_id uuid references public.acquisition_jobs (id) on delete set null,
  audio_asset_id uuid references public.audio_assets (id) on delete set null,
  stage text not null,
  status text not null check (status in ('pending', 'running', 'completed', 'failed')),
  details jsonb not null default '{}'::jsonb,
  started_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz not null default now()
);

create index processing_jobs_acquisition_idx on public.processing_jobs (acquisition_job_id);

create table public.audio_fingerprints (
  id uuid primary key default gen_random_uuid(),
  audio_asset_id uuid not null references public.audio_assets (id) on delete cascade,
  algorithm text not null,
  value text not null,
  created_at timestamptz not null default now(),
  unique (audio_asset_id, algorithm)
);

-- Provider logs never store credentials.
create table public.provider_logs (
  id bigserial primary key,
  provider_slug text,
  job_id uuid,
  direction text not null check (direction in ('request', 'response', 'error')),
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index provider_logs_job_idx on public.provider_logs (job_id, created_at desc);

-- RLS: admin read only; the service role bypasses RLS for worker writes.
alter table public.acquisition_providers enable row level security;
alter table public.acquisition_jobs enable row level security;
alter table public.acquisition_requests enable row level security;
alter table public.processing_jobs enable row level security;
alter table public.audio_fingerprints enable row level security;
alter table public.provider_logs enable row level security;

revoke all on public.acquisition_providers, public.acquisition_jobs,
  public.acquisition_requests, public.processing_jobs, public.audio_fingerprints,
  public.provider_logs
  from anon, authenticated;
revoke all on sequence public.provider_logs_id_seq from anon, authenticated;

grant select on public.acquisition_providers, public.acquisition_jobs,
  public.acquisition_requests, public.processing_jobs, public.audio_fingerprints,
  public.provider_logs
  to authenticated;

create policy "admins read acquisition_providers"
  on public.acquisition_providers for select to authenticated using (public.is_admin());
create policy "admins read acquisition_jobs"
  on public.acquisition_jobs for select to authenticated using (public.is_admin());
create policy "admins read acquisition_requests"
  on public.acquisition_requests for select to authenticated using (public.is_admin());
create policy "admins read processing_jobs"
  on public.processing_jobs for select to authenticated using (public.is_admin());
create policy "admins read audio_fingerprints"
  on public.audio_fingerprints for select to authenticated using (public.is_admin());
create policy "admins read provider_logs"
  on public.provider_logs for select to authenticated using (public.is_admin());

-- A requester may watch their own pending job (Realtime) and see their own requests.
create policy "requesters read own requests"
  on public.acquisition_requests for select to authenticated using (auth.uid() = user_id);
create policy "requesters read jobs they requested"
  on public.acquisition_jobs for select to authenticated
  using (exists (select 1 from public.acquisition_requests r
                 where r.job_id = acquisition_jobs.id and r.user_id = auth.uid()));

-- Realtime for job progress and notifications (Supabase only).
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.acquisition_jobs;
    alter publication supabase_realtime add table public.acquisition_requests;
  end if;
end;
$$;

-- Request an acquisition for a recording key. Concurrent requests share one job.
create or replace function public.request_acquisition(
  p_source_url text,
  p_source_metadata jsonb,
  p_recording_key text
)
returns table (job_id uuid, job_status text, song_id uuid, is_new_job boolean)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_user uuid := auth.uid();
  v_existing_song uuid;
  v_job_id uuid;
  v_job_status text;
  v_inserted boolean := false;
begin
  if v_user is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;
  if p_recording_key is null or btrim(p_recording_key) = '' then
    raise exception 'recording_key is required' using errcode = '22023';
  end if;
  if p_source_url is null or p_source_url !~* '^https://' then
    raise exception 'source_url must be an https URL' using errcode = '22023';
  end if;

  -- A published song for this recording is ready: no job is needed.
  select s.id into v_existing_song
    from public.songs s
   where s.recording_key = p_recording_key
     and s.is_published
   limit 1;

  if v_existing_song is not null then
    return query select null::uuid, 'completed'::text, v_existing_song, false;
    return;
  end if;

  insert into public.acquisition_jobs (recording_key, provider_slug, source_url, source_metadata)
  values (
    p_recording_key,
    (select p.slug from public.acquisition_providers p where p.is_enabled order by p.slug limit 1),
    p_source_url,
    coalesce(p_source_metadata, '{}'::jsonb)
  )
  on conflict (recording_key) where status not in ('completed', 'failed') do nothing
  returning id, status into v_job_id, v_job_status;

  if v_job_id is not null then
    v_inserted := true;
  else
    select j.id, j.status into v_job_id, v_job_status
      from public.acquisition_jobs j
     where j.recording_key = p_recording_key
       and j.status not in ('completed', 'failed')
     limit 1;
  end if;

  insert into public.acquisition_requests (job_id, user_id, source_metadata)
  values (v_job_id, v_user, coalesce(p_source_metadata, '{}'::jsonb))
  on conflict (job_id, user_id) do nothing;

  return query select v_job_id, v_job_status, null::uuid, v_inserted;
end;
$$;

-- Claim the oldest claimable job for a worker. A retryable failed job is reset to
-- pending so the worker resumes from the last completed stage.
create or replace function public.claim_acquisition_job(p_worker_id text)
returns setof public.acquisition_jobs
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  if p_worker_id is null or btrim(p_worker_id) = '' then
    raise exception 'worker id is required' using errcode = '22023';
  end if;

  -- Pending jobs, retryable failed jobs, and jobs left in a resumable stage by
  -- a retry or a stale-claim reset (claimed_by is null, not completed/failed).
  select j.id into v_id
    from public.acquisition_jobs j
   where j.claimed_by is null
     and j.status <> 'completed'
     and (j.status <> 'failed' or j.retry_count < j.max_retries)
   order by j.created_at
   limit 1
   for update skip locked;

  if v_id is null then
    return;
  end if;

  return query
    update public.acquisition_jobs j
       set claimed_by = p_worker_id,
           claimed_at = now(),
           status = case when j.status = 'failed' then 'pending' else j.status end,
           updated_at = now()
     where j.id = v_id
    returning j.*;
end;
$$;

-- Move a job from one status to the next and patch whitelisted columns.
create or replace function public.advance_acquisition_job(
  p_job_id uuid,
  p_from text,
  p_to text,
  p_patch jsonb default '{}'::jsonb
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_set text := 'status = $4, updated_at = now()';
  v_key text;
  v_type text;
  v_rows int;
begin
  if p_to is null or p_to not in ('pending', 'submitted', 'acquiring', 'received', 'validating',
                                  'processing', 'uploading', 'registering', 'completed', 'failed') then
    raise exception 'invalid job status %', coalesce(p_to, 'NULL') using errcode = '22023';
  end if;

  for v_key in select jsonb_object_keys(coalesce(p_patch, '{}'::jsonb)) loop
    v_type := case v_key
      when 'song_id' then 'uuid'
      when 'audio_asset_id' then 'uuid'
      when 'retry_count' then 'int'
      when 'max_retries' then 'int'
      when 'claimed_at' then 'timestamptz'
      when 'submitted_at' then 'timestamptz'
      when 'completed_at' then 'timestamptz'
      when 'metadata' then 'jsonb'
      when 'source_metadata' then 'jsonb'
      when 'provider_slug' then 'text'
      when 'source_url' then 'text'
      when 'provider_job_id' then 'text'
      when 'error_code' then 'text'
      when 'error_detail' then 'text'
      when 'claimed_by' then 'text'
      else null
    end;
    if v_type is null then
      raise exception 'column % cannot be patched', v_key using errcode = '22023';
    end if;
    if v_type = 'jsonb' then
      v_set := v_set || format(', %I = ($3::jsonb -> %L)', v_key, v_key);
    elsif v_type = 'text' then
      v_set := v_set || format(', %I = ($3::jsonb ->> %L)', v_key, v_key);
    else
      v_set := v_set || format(', %I = nullif($3::jsonb ->> %L, '''')::%s', v_key, v_key, v_type);
    end if;
  end loop;

  execute format('update public.acquisition_jobs set %s where id = $1 and status = $2', v_set)
    using p_job_id, p_from, coalesce(p_patch, '{}'::jsonb), p_to;
  get diagnostics v_rows = row_count;
  return v_rows > 0;
end;
$$;

revoke all on function public.request_acquisition(text, jsonb, text) from public;
revoke all on function public.claim_acquisition_job(text) from public;
revoke all on function public.advance_acquisition_job(uuid, text, text, jsonb) from public;

grant execute on function public.request_acquisition(text, jsonb, text) to authenticated;
grant execute on function public.claim_acquisition_job(text) to service_role;
grant execute on function public.advance_acquisition_job(uuid, text, text, jsonb) to service_role;
