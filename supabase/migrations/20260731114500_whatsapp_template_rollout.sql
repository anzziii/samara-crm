create or replace function public.sync_booking_whatsapp_automations()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  resort_today date := (now() at time zone 'Asia/Kolkata')::date;
  booking_created_on date := (new.created_at at time zone 'Asia/Kolkata')::date;
  reminder_time timestamptz;
  reminder_eligible boolean;
  confirmation_template text;
begin
  reminder_time := ((new.checkin_date - 1) + time '18:00') at time zone 'Asia/Kolkata';
  reminder_eligible := new.checkin_date - booking_created_on >= 2;
  confirmation_template := case
    when reminder_eligible then 'samara_booking_confirmation_v2'
    else 'samara_booking_confirmation_v3'
  end;

  if new.status = 'confirmed' and new.whatsapp_automation_enabled then
    if tg_op = 'INSERT'
       or old.status is distinct from 'confirmed'
       or old.whatsapp_automation_enabled is distinct from true then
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
        confirmation_template,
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

    if new.checkin_date > resort_today and reminder_eligible then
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
        'samara_pre_arrival_reminder_v2',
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
      delete from public.whatsapp_messages
      where booking_id = new.id
        and kind = 'pre_arrival'
        and status in ('pending', 'retry', 'budget_paused', 'failed', 'skipped');

      update public.whatsapp_messages
      set status = 'skipped',
          last_error = case
            when new.checkin_date <= resort_today
              then 'The arrival date is today or has already passed.'
            else 'The booking was created less than two calendar days before check-in.'
          end
      where booking_id = new.id
        and kind = 'pre_arrival'
        and status = 'processing';
    end if;
  else
    update public.whatsapp_messages
    set status = 'skipped',
        last_error = case
          when not new.whatsapp_automation_enabled
            then 'WhatsApp automation was turned off for this booking.'
          when new.status = 'cancelled' then 'The booking was cancelled.'
          when new.status = 'blocked' then 'Temporary blocks do not send guest messages.'
          else 'The booking no longer requires this scheduled message.'
        end
    where booking_id = new.id
      and status in ('pending', 'retry', 'processing', 'budget_paused', 'failed');
  end if;

  return new;
end;
$$;

update public.whatsapp_messages as message
set template_name = case
  when message.kind = 'pre_arrival' then 'samara_pre_arrival_reminder_v2'
  when booking.checkin_date - (booking.created_at at time zone 'Asia/Kolkata')::date >= 2
    then 'samara_booking_confirmation_v2'
  else 'samara_booking_confirmation_v3'
end
from public.bookings as booking
where message.booking_id = booking.id
  and message.status in ('pending', 'retry', 'budget_paused', 'failed', 'skipped');
