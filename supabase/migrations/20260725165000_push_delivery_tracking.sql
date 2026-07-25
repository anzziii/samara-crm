alter table public.notification_events
  add column push_delivery_count integer not null default 0,
  add column push_failure_count integer not null default 0,
  add column push_last_error text;
