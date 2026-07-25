create table public.notification_events (
  id uuid primary key default gen_random_uuid(),
  event_type text not null,
  title text not null,
  message text not null,
  href text not null,
  related_booking_id uuid references public.bookings(id) on delete cascade,
  created_by uuid references auth.users(id) on delete set null,
  push_dispatched_at timestamptz,
  created_at timestamptz not null default now()
);

create index notification_events_created_idx
on public.notification_events (created_at desc);

create index notification_events_booking_idx
on public.notification_events (related_booking_id);

create index notification_events_pending_push_idx
on public.notification_events (created_at)
where push_dispatched_at is null;

create table public.notification_reads (
  notification_id uuid not null references public.notification_events(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (notification_id, user_id)
);

create index notification_reads_user_idx
on public.notification_reads (user_id, read_at desc);

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index push_subscriptions_user_idx
on public.push_subscriptions (user_id);

create trigger push_subscriptions_updated_at
before update on public.push_subscriptions
for each row execute function public.set_updated_at();

alter table public.notification_events enable row level security;
alter table public.notification_reads enable row level security;
alter table public.push_subscriptions enable row level security;

create policy notification_events_active_read
on public.notification_events
for select to authenticated
using (public.is_active_user());

create policy notification_reads_self_read
on public.notification_reads
for select to authenticated
using (user_id = auth.uid());

create policy notification_reads_self_insert
on public.notification_reads
for insert to authenticated
with check (user_id = auth.uid());

create policy notification_reads_self_update
on public.notification_reads
for update to authenticated
using (user_id = auth.uid())
with check (user_id = auth.uid());

create policy push_subscriptions_self_read
on public.push_subscriptions
for select to authenticated
using (user_id = auth.uid());

create policy push_subscriptions_self_insert
on public.push_subscriptions
for insert to authenticated
with check (user_id = auth.uid());

create policy push_subscriptions_self_update
on public.push_subscriptions
for update to authenticated
using (user_id = auth.uid())
with check (user_id = auth.uid());

create policy push_subscriptions_self_delete
on public.push_subscriptions
for delete to authenticated
using (user_id = auth.uid());

create or replace function public.create_new_booking_notification()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  status_label text;
begin
  status_label := case
    when new.status = 'blocked' then 'New temporary block'
    else 'New confirmed booking'
  end;

  insert into public.notification_events (
    event_type,
    title,
    message,
    href,
    related_booking_id,
    created_by
  )
  values (
    case when new.status = 'blocked' then 'booking_blocked' else 'booking_created' end,
    status_label,
    new.reference || ' · ' || to_char(new.checkin_date, 'DD Mon') || '–' || to_char(new.checkout_date, 'DD Mon YYYY'),
    '/bookings/' || new.id,
    new.id,
    new.created_by
  );

  return new;
end;
$$;

create trigger notify_new_booking
after insert on public.bookings
for each row execute function public.create_new_booking_notification();

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'notification_events',
    'notification_reads'
  ]
  loop
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = table_name
    ) then
      execute format(
        'alter publication supabase_realtime add table public.%I',
        table_name
      );
    end if;
  end loop;
end;
$$;
