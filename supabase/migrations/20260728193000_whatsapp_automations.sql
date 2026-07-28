create table public.whatsapp_messages (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id) on delete cascade,
  kind text not null check (kind in ('confirmation', 'pre_arrival')),
  recipient_phone text not null,
  template_name text not null,
  status text not null default 'pending'
    check (status in ('pending', 'processing', 'retry', 'sent', 'delivered', 'read', 'failed', 'skipped')),
  scheduled_for timestamptz not null,
  next_attempt_at timestamptz not null default now(),
  attempt_count integer not null default 0 check (attempt_count >= 0),
  message_id text unique,
  confirmation_version integer,
  last_error text,
  failure_code text,
  sent_at timestamptz,
  delivered_at timestamptz,
  read_at timestamptz,
  failed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (booking_id, kind)
);

create index whatsapp_messages_due_idx
on public.whatsapp_messages (scheduled_for, next_attempt_at)
where status in ('pending', 'retry');

create index whatsapp_messages_booking_idx
on public.whatsapp_messages (booking_id, created_at desc);

create index whatsapp_messages_message_id_idx
on public.whatsapp_messages (message_id)
where message_id is not null;

create trigger whatsapp_messages_updated_at
before update on public.whatsapp_messages
for each row execute function public.set_updated_at();

alter table public.whatsapp_messages enable row level security;

create policy whatsapp_messages_active_read
on public.whatsapp_messages
for select to authenticated
using (public.is_active_user());

create or replace function public.sync_booking_whatsapp_automations()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  resort_today date := (now() at time zone 'Asia/Kolkata')::date;
  reminder_time timestamptz;
begin
  reminder_time := ((new.checkin_date - 1) + time '18:00') at time zone 'Asia/Kolkata';

  if new.status = 'confirmed' then
    if tg_op = 'INSERT' or old.status is distinct from 'confirmed' then
      insert into public.whatsapp_messages (
        booking_id,
        kind,
        recipient_phone,
        template_name,
        status,
        scheduled_for,
        next_attempt_at
      )
      values (
        new.id,
        'confirmation',
        new.phone_display,
        'samara_booking_confirmation',
        'pending',
        now(),
        now()
      )
      on conflict (booking_id, kind) do update
      set recipient_phone = excluded.recipient_phone,
          template_name = excluded.template_name,
          status = case
            when public.whatsapp_messages.status in ('sent', 'delivered', 'read') then public.whatsapp_messages.status
            else 'pending'
          end,
          scheduled_for = case
            when public.whatsapp_messages.status in ('sent', 'delivered', 'read') then public.whatsapp_messages.scheduled_for
            else excluded.scheduled_for
          end,
          next_attempt_at = case
            when public.whatsapp_messages.status in ('sent', 'delivered', 'read') then public.whatsapp_messages.next_attempt_at
            else now()
          end,
          last_error = case
            when public.whatsapp_messages.status in ('sent', 'delivered', 'read') then public.whatsapp_messages.last_error
            else null
          end,
          failure_code = case
            when public.whatsapp_messages.status in ('sent', 'delivered', 'read') then public.whatsapp_messages.failure_code
            else null
          end;
    end if;

    if new.checkin_date > resort_today then
      insert into public.whatsapp_messages (
        booking_id,
        kind,
        recipient_phone,
        template_name,
        status,
        scheduled_for,
        next_attempt_at
      )
      values (
        new.id,
        'pre_arrival',
        new.phone_display,
        'samara_pre_arrival_reminder',
        'pending',
        reminder_time,
        reminder_time
      )
      on conflict (booking_id, kind) do update
      set recipient_phone = excluded.recipient_phone,
          template_name = excluded.template_name,
          status = case
            when public.whatsapp_messages.status in ('sent', 'delivered', 'read') then public.whatsapp_messages.status
            else 'pending'
          end,
          scheduled_for = case
            when public.whatsapp_messages.status in ('sent', 'delivered', 'read') then public.whatsapp_messages.scheduled_for
            else excluded.scheduled_for
          end,
          next_attempt_at = case
            when public.whatsapp_messages.status in ('sent', 'delivered', 'read') then public.whatsapp_messages.next_attempt_at
            else excluded.next_attempt_at
          end,
          last_error = case
            when public.whatsapp_messages.status in ('sent', 'delivered', 'read') then public.whatsapp_messages.last_error
            else null
          end,
          failure_code = case
            when public.whatsapp_messages.status in ('sent', 'delivered', 'read') then public.whatsapp_messages.failure_code
            else null
          end;
    else
      update public.whatsapp_messages
      set status = 'skipped',
          last_error = 'The arrival date is today or has already passed.'
      where booking_id = new.id
        and kind = 'pre_arrival'
        and status in ('pending', 'retry', 'processing', 'failed');
    end if;
  else
    update public.whatsapp_messages
    set status = 'skipped',
        last_error = case
          when new.status = 'cancelled' then 'The booking was cancelled.'
          when new.status = 'blocked' then 'Temporary blocks do not send guest messages.'
          else 'The booking no longer requires this scheduled message.'
        end
    where booking_id = new.id
      and status in ('pending', 'retry', 'processing', 'failed');
  end if;

  return new;
end;
$$;

create trigger sync_booking_whatsapp
after insert or update of status, checkin_date, checkout_date, phone_display
on public.bookings
for each row execute function public.sync_booking_whatsapp_automations();

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'whatsapp_messages'
  ) then
    alter publication supabase_realtime add table public.whatsapp_messages;
  end if;
end;
$$;
