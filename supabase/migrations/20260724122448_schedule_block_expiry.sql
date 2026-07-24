create extension if not exists pg_cron with schema pg_catalog;

create or replace function public.run_expire_blocked_bookings_job()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  run_id uuid;
  affected integer;
begin
  insert into public.scheduled_job_runs (job_name, status)
  values ('expire-blocked-bookings', 'running')
  returning id into run_id;

  affected := public.expire_blocked_bookings();

  update public.scheduled_job_runs
  set status = 'succeeded',
      finished_at = now(),
      processed_count = affected
  where id = run_id;
  return affected;
exception when others then
  update public.scheduled_job_runs
  set status = 'failed',
      finished_at = now(),
      error_message = sqlerrm
  where id = run_id;
  raise;
end;
$$;

revoke all on function public.run_expire_blocked_bookings_job() from public;

do $$
declare
  existing_job bigint;
begin
  select jobid into existing_job from cron.job where jobname = 'samara-expire-blocks';
  if existing_job is not null then
    perform cron.unschedule(existing_job);
  end if;
  perform cron.schedule(
    'samara-expire-blocks',
    '15 * * * *',
    'select public.run_expire_blocked_bookings_job();'
  );
end;
$$;
