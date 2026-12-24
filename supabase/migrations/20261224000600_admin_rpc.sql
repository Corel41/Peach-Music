-- Task 22: admin RPC to retry a failed acquisition job without the service role.
-- Allowed for admins only (is_admin()). Moves a failed job with
-- retry_count < max_retries back to the status of its last completed stage
-- (job.metadata.progress, same mapping as the worker's resumeStatusForProgress)
-- and clears the claim and error fields. Completed jobs are never changed.

create or replace function public.retry_acquisition_job(p_job_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_job public.acquisition_jobs;
  v_progress text;
  v_target text;
begin
  if not public.is_admin() then
    raise exception 'admin role required' using errcode = '42501';
  end if;
  if p_job_id is null then
    return false;
  end if;

  select * into v_job
    from public.acquisition_jobs
   where id = p_job_id
   for update;
  if not found then
    return false;
  end if;
  if v_job.status <> 'failed' or v_job.retry_count >= v_job.max_retries then
    return false;
  end if;

  v_progress := v_job.metadata ->> 'progress';
  v_target := case v_progress
    when 'submitted' then 'submitted'
    when 'received' then 'received'
    when 'validated' then 'processing'
    when 'uploaded' then 'uploading'
    else 'pending'
  end;

  update public.acquisition_jobs
     set status = v_target,
         claimed_by = null,
         claimed_at = null,
         error_code = null,
         error_detail = null,
         updated_at = now()
   where id = p_job_id;

  return true;
end;
$$;

revoke all on function public.retry_acquisition_job(uuid) from public;
grant execute on function public.retry_acquisition_job(uuid) to authenticated, service_role;
