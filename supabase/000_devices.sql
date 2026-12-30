-- 000: device health, device logs, log requests and the admin check.
-- This file goes first because 011, 013 and 025 use the tables below.
-- The app writes only through report_device, upload_device_log and upload_problem_log (013).
-- Only an admin can read the tables. An admin is a row in app_admins (add it in the Supabase dashboard).

create extension if not exists pg_cron;

-- 1) Admin accounts -------------------------------------------------------------------------------------------------
create table if not exists public.app_admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.app_admins enable row level security;
revoke all on public.app_admins from anon, authenticated;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.app_admins where user_id = auth.uid());
$$;
revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated, service_role;

-- 2) Tables ---------------------------------------------------------------------------------------------------------
create table if not exists public.devices (
  device_id text primary key check (char_length(device_id) between 3 and 120),
  model text not null default '',
  os text not null default '',
  app_version text not null default '',
  channel text not null default '',
  update_id text not null default '',
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now()
);
create index if not exists devices_last_seen on public.devices (last_seen desc);

create table if not exists public.device_health (
  device_id text not null references public.devices (device_id) on delete cascade,
  day date not null,
  sessions integer not null default 0,
  crashes integer not null default 0,
  errors integer not null default 0,
  freezes integer not null default 0,
  janks integer not null default 0,
  memory_warnings integer not null default 0,
  startup_ms integer,
  peak_js_mb integer,
  log_lines integer not null default 0,
  primary key (device_id, day)
);
create index if not exists device_health_day on public.device_health (day desc);

create table if not exists public.log_requests (
  device_id text not null references public.devices (device_id) on delete cascade,
  day date not null,
  requested_at timestamptz not null default now(),
  fulfilled_at timestamptz,
  primary key (device_id, day)
);

create table if not exists public.device_logs (
  device_id text not null references public.devices (device_id) on delete cascade,
  day date not null,
  content text not null,
  bytes integer not null,
  auto boolean not null default false,
  uploaded_at timestamptz not null default now(),
  primary key (device_id, day)
);
create index if not exists device_logs_uploaded on public.device_logs (uploaded_at);

-- 3) Access: admins read and ask for logs; writes go through the functions below -------------------------------------
alter table public.devices enable row level security;
alter table public.device_health enable row level security;
alter table public.log_requests enable row level security;
alter table public.device_logs enable row level security;

revoke all on public.devices from anon, authenticated;
revoke all on public.device_health from anon, authenticated;
revoke all on public.log_requests from anon, authenticated;
revoke all on public.device_logs from anon, authenticated;

grant select on public.devices to authenticated, service_role;
grant select on public.device_health to authenticated, service_role;
grant select on public.device_logs to authenticated, service_role;
grant select, insert, update on public.log_requests to authenticated, service_role;

drop policy if exists "devices: admin reads" on public.devices;
create policy "devices: admin reads" on public.devices for select to authenticated using (public.is_admin());
drop policy if exists "device health: admin reads" on public.device_health;
create policy "device health: admin reads" on public.device_health for select to authenticated using (public.is_admin());
drop policy if exists "device logs: admin reads" on public.device_logs;
create policy "device logs: admin reads" on public.device_logs for select to authenticated using (public.is_admin());
drop policy if exists "log requests: admin reads" on public.log_requests;
create policy "log requests: admin reads" on public.log_requests for select to authenticated using (public.is_admin());
drop policy if exists "log requests: admin asks" on public.log_requests;
create policy "log requests: admin asks" on public.log_requests for insert to authenticated with check (public.is_admin());
drop policy if exists "log requests: admin changes" on public.log_requests;
create policy "log requests: admin changes" on public.log_requests for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- 4) report_device: the phone sends its health counts and gets back the days an admin asked for ---------------------
create or replace function public.report_device(p jsonb)
returns text[]
language plpgsql security definer set search_path = public as $$
declare
  v_id text;
  v_day jsonb;
  v_pending text[];
begin
  if p is null or jsonb_typeof(p) <> 'object' then
    raise exception 'bad device id' using errcode = 'P0001';
  end if;
  v_id := trim(coalesce(p ->> 'device_id', ''));
  if char_length(v_id) < 3 or char_length(v_id) > 120 then
    raise exception 'bad device id' using errcode = 'P0001';
  end if;

  insert into public.devices (device_id, model, os, app_version, channel, update_id)
  values (
    v_id,
    left(coalesce(p ->> 'model', ''), 120),
    left(coalesce(p ->> 'os', ''), 120),
    left(coalesce(p ->> 'app_version', ''), 60),
    left(coalesce(p ->> 'channel', ''), 60),
    left(coalesce(p ->> 'update_id', ''), 120)
  )
  on conflict (device_id) do update set
    model = excluded.model,
    os = excluded.os,
    app_version = excluded.app_version,
    channel = excluded.channel,
    update_id = excluded.update_id,
    last_seen = now();

  if jsonb_typeof(p -> 'days') = 'array' then
    for v_day in select value from jsonb_array_elements(p -> 'days') loop
      if coalesce(v_day ->> 'day', '') ~ '^\d{4}-\d{2}-\d{2}$' then
        insert into public.device_health (
          device_id, day, sessions, crashes, errors, freezes, janks,
          memory_warnings, startup_ms, peak_js_mb, log_lines
        ) values (
          v_id,
          (v_day ->> 'day')::date,
          greatest(0, coalesce((v_day ->> 'sessions')::int, 0)),
          greatest(0, coalesce((v_day ->> 'crashes')::int, 0)),
          greatest(0, coalesce((v_day ->> 'errors')::int, 0)),
          greatest(0, coalesce((v_day ->> 'freezes')::int, 0)),
          greatest(0, coalesce((v_day ->> 'janks')::int, 0)),
          greatest(0, coalesce((v_day ->> 'memory_warnings')::int, 0)),
          nullif(v_day ->> 'startup_ms', '')::int,
          nullif(v_day ->> 'peak_js_mb', '')::int,
          greatest(0, coalesce((v_day ->> 'log_lines')::int, 0))
        )
        on conflict (device_id, day) do update set
          sessions = excluded.sessions,
          crashes = excluded.crashes,
          errors = excluded.errors,
          freezes = excluded.freezes,
          janks = excluded.janks,
          memory_warnings = excluded.memory_warnings,
          startup_ms = excluded.startup_ms,
          peak_js_mb = excluded.peak_js_mb,
          log_lines = excluded.log_lines;
      end if;
    end loop;
  end if;

  select coalesce(array_agg(day::text order by day), '{}')
    into v_pending
  from public.log_requests
  where device_id = v_id and fulfilled_at is null and day >= current_date - 30;
  return v_pending;
end $$;
revoke all on function public.report_device(jsonb) from public;
grant execute on function public.report_device(jsonb) to anon, authenticated, service_role;

-- 5) upload_device_log: the phone answers an admin request (keeps the last 1 M characters) --------------------------
create or replace function public.upload_device_log(p_device text, p_day date, p_content text)
returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if p_device is null or p_day is null or p_content is null then
    return false;
  end if;
  if not exists (
    select 1 from public.log_requests
    where device_id = p_device and day = p_day and fulfilled_at is null
  ) then
    return false;
  end if;
  if length(p_content) > 1048576 then
    p_content := right(p_content, 1048576);
  end if;
  insert into public.device_logs (device_id, day, content, bytes, auto)
  values (p_device, p_day, p_content, octet_length(p_content), false)
  on conflict (device_id, day) do update set
    content = excluded.content,
    bytes = excluded.bytes,
    auto = false,
    uploaded_at = now();
  update public.log_requests
  set fulfilled_at = now()
  where device_id = p_device and day = p_day;
  return true;
end $$;
revoke all on function public.upload_device_log(text, date, text) from public;
grant execute on function public.upload_device_log(text, date, text) to anon, authenticated, service_role;

-- 6) Clean up old automatic logs (013 changes the keep time to 3 days) ----------------------------------------------
select cron.unschedule('device-logs-auto-cleanup') where exists (select 1 from cron.job where jobname = 'device-logs-auto-cleanup');
select cron.schedule(
  'device-logs-auto-cleanup',
  '17 3 * * *',
  $$delete from public.device_logs where auto and uploaded_at < now() - interval '7 days'$$
);
