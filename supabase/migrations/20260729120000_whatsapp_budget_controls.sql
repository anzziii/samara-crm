alter table public.resort_settings
  add column whatsapp_warning_limit_inr numeric(12,2) not null default 100
    check (whatsapp_warning_limit_inr >= 0),
  add column whatsapp_pause_limit_inr numeric(12,2) not null default 200
    check (whatsapp_pause_limit_inr > 0),
  add column whatsapp_estimated_message_cost_inr numeric(8,4) not null default 0.15
    check (whatsapp_estimated_message_cost_inr > 0),
  add constraint resort_settings_whatsapp_budget_limits_check
    check (whatsapp_warning_limit_inr < whatsapp_pause_limit_inr);

alter table public.whatsapp_messages
  add column budget_period date,
  add column budget_reserved_inr numeric(12,4) not null default 0
    check (budget_reserved_inr >= 0);

alter table public.whatsapp_messages
  drop constraint whatsapp_messages_status_check;

alter table public.whatsapp_messages
  add constraint whatsapp_messages_status_check
  check (
    status in (
      'pending',
      'processing',
      'retry',
      'budget_paused',
      'sent',
      'delivered',
      'read',
      'failed',
      'skipped'
    )
  );

create index whatsapp_messages_budget_period_idx
on public.whatsapp_messages (budget_period, status)
where budget_reserved_inr > 0;

create or replace function public.reserve_whatsapp_budget(p_message_id uuid)
returns table (
  claimed boolean,
  budget_paused boolean,
  warning_reached boolean,
  usage_before numeric,
  usage_after numeric,
  warning_limit numeric,
  pause_limit numeric,
  budget_period date
)
language plpgsql
security definer
set search_path = public
as $$
declare
  config public.resort_settings%rowtype;
  queued public.whatsapp_messages%rowtype;
  period_start date;
  period_started_at timestamptz;
  current_usage numeric(12,4);
  message_cost numeric(12,4);
  crossed_warning boolean;
begin
  select *
  into config
  from public.resort_settings
  where id = true
  for update;

  if not found then
    raise exception 'Resort settings are unavailable.';
  end if;

  select *
  into queued
  from public.whatsapp_messages
  where id = p_message_id
  for update;

  if not found or queued.status not in ('pending', 'retry', 'budget_paused') then
    return query
    select false, false, false, 0::numeric, 0::numeric,
      config.whatsapp_warning_limit_inr,
      config.whatsapp_pause_limit_inr,
      null::date;
    return;
  end if;

  period_start := date_trunc(
    'month',
    now() at time zone config.timezone
  )::date;
  period_started_at := period_start::timestamp at time zone config.timezone;
  message_cost := config.whatsapp_estimated_message_cost_inr;

  select coalesce(sum(message.budget_reserved_inr), 0)
  into current_usage
  from public.whatsapp_messages as message
  where message.budget_period = period_start
    and message.status in ('processing', 'sent', 'delivered', 'read');

  if current_usage + message_cost > config.whatsapp_pause_limit_inr then
    update public.whatsapp_messages
    set status = 'budget_paused',
        last_error = 'CRM WhatsApp pause limit reached. Raise the limit in Settings to resume.',
        failure_code = 'BUDGET_PAUSED',
        budget_period = null,
        budget_reserved_inr = 0
    where id = queued.id;

    insert into public.notification_events (
      event_type,
      title,
      message,
      href
    )
    select
      'whatsapp_budget_paused',
      'WhatsApp automation paused',
      'The monthly CRM pause limit of ₹' ||
        trim(to_char(config.whatsapp_pause_limit_inr, 'FM999999990.00')) ||
        ' has been reached. No further automated messages will send.',
      '/settings'
    where not exists (
      select 1
      from public.notification_events
      where event_type = 'whatsapp_budget_paused'
        and created_at >= period_started_at
    );

    return query
    select
      false,
      true,
      current_usage >= config.whatsapp_warning_limit_inr,
      current_usage,
      current_usage,
      config.whatsapp_warning_limit_inr,
      config.whatsapp_pause_limit_inr,
      period_start;
    return;
  end if;

  crossed_warning :=
    config.whatsapp_warning_limit_inr > 0
    and current_usage < config.whatsapp_warning_limit_inr
    and current_usage + message_cost >= config.whatsapp_warning_limit_inr;

  update public.whatsapp_messages
  set status = 'processing',
      attempt_count = attempt_count + 1,
      budget_period = period_start,
      budget_reserved_inr = message_cost,
      last_error = null,
      failure_code = null
  where id = queued.id;

  if crossed_warning then
    insert into public.notification_events (
      event_type,
      title,
      message,
      href
    )
    values (
      'whatsapp_budget_warning',
      'WhatsApp budget warning',
      'Estimated monthly WhatsApp spend has reached the ₹' ||
        trim(to_char(config.whatsapp_warning_limit_inr, 'FM999999990.00')) ||
        ' warning limit.',
      '/settings'
    );
  end if;

  return query
  select
    true,
    false,
    crossed_warning,
    current_usage,
    current_usage + message_cost,
    config.whatsapp_warning_limit_inr,
    config.whatsapp_pause_limit_inr,
    period_start;
end;
$$;

revoke all on function public.reserve_whatsapp_budget(uuid) from public;
revoke all on function public.reserve_whatsapp_budget(uuid) from anon;
revoke all on function public.reserve_whatsapp_budget(uuid) from authenticated;
grant execute on function public.reserve_whatsapp_budget(uuid) to service_role;
