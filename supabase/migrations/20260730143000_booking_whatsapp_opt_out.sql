alter table public.bookings
add column if not exists whatsapp_automation_enabled boolean not null default true;

comment on column public.bookings.whatsapp_automation_enabled is
'Controls whether confirmation and pre-arrival WhatsApp automations are queued for this booking.';

create or replace function public.create_booking(
  payload jsonb,
  unit_codes text[],
  allow_category_mix boolean default false,
  category_mix_reason text default null
)
returns public.bookings
language plpgsql
security invoker
set search_path = public
as $$
declare
  actor uuid := auth.uid();
  created_booking public.bookings;
  selected_count integer;
  expected_count integer := coalesce(array_length(unit_codes, 1), 0);
  checkin_value date := (payload->>'checkin_date')::date;
  checkout_value date := (payload->>'checkout_date')::date;
  category_value public.booking_category := (payload->>'category')::public.booking_category;
  booking_status_value public.booking_status := (payload->>'status')::public.booking_status;
  payment_amount numeric := coalesce((payload->>'initial_payment')::numeric, 0);
  block_kind public.block_type;
  block_expiry timestamptz;
begin
  if public.current_profile_role() not in ('owner_admin', 'booking_staff') then
    raise exception 'Not authorized';
  end if;
  if expected_count < 1 then
    raise exception 'Select at least one unit';
  end if;
  if checkout_value <= checkin_value then
    raise exception 'Check-out must be after check-in';
  end if;
  if booking_status_value not in ('confirmed', 'blocked') then
    raise exception 'Only Confirmed or Blocked can be used when creating a booking';
  end if;
  if public.has_category_mix(category_value, checkin_value, checkout_value, null)
     and not allow_category_mix then
    raise exception 'CATEGORY_MIX_CONFIRMATION_REQUIRED';
  end if;
  if allow_category_mix and nullif(trim(category_mix_reason), '') is null then
    raise exception 'A category-mixing override reason is required';
  end if;

  if booking_status_value = 'blocked' then
    block_kind := coalesce((payload->>'block_type')::public.block_type, '24_hours');
    block_expiry := now() + case block_kind when '3_days' then interval '3 days' else interval '24 hours' end;
  end if;

  insert into public.bookings (
    reference,
    guest_name,
    phone_display,
    phone_normalized,
    city,
    category,
    checkin_date,
    checkout_date,
    nights,
    adults,
    children,
    pricing_type,
    rate_amount,
    pricing_multiplier,
    total_amount,
    breakfast,
    source,
    agent_id,
    commission_fixed,
    status,
    block_type,
    block_expires_at,
    notes,
    mix_override_reason,
    whatsapp_automation_enabled,
    created_by,
    updated_by
  )
  values (
    null,
    trim(payload->>'guest_name'),
    trim(payload->>'phone'),
    regexp_replace(payload->>'phone', '\D', '', 'g'),
    nullif(trim(payload->>'city'), ''),
    category_value,
    checkin_value,
    checkout_value,
    checkout_value - checkin_value,
    coalesce((payload->>'adults')::integer, 1),
    coalesce((payload->>'children')::integer, 0),
    (payload->>'pricing_type')::public.pricing_type,
    nullif(payload->>'rate_amount', '')::numeric,
    coalesce((payload->>'pricing_multiplier')::numeric, 1),
    (payload->>'total_amount')::numeric,
    coalesce((payload->>'breakfast')::public.breakfast_option, 'included'),
    coalesce((payload->>'source')::public.booking_source, 'direct'),
    nullif(payload->>'agent_id', '')::uuid,
    coalesce((payload->>'commission_fixed')::numeric, 0),
    booking_status_value,
    block_kind,
    block_expiry,
    nullif(trim(payload->>'notes'), ''),
    case when allow_category_mix then trim(category_mix_reason) else null end,
    coalesce((payload->>'whatsapp_automation_enabled')::boolean, true),
    actor,
    actor
  )
  returning * into created_booking;

  insert into public.booking_units (booking_id, unit_id, checkin_date, checkout_date, status)
  select created_booking.id, u.id, created_booking.checkin_date, created_booking.checkout_date, created_booking.status
  from public.units u
  where u.code = any(unit_codes) and u.is_active = true;

  get diagnostics selected_count = row_count;
  if selected_count <> expected_count then
    raise exception 'One or more selected units are invalid or inactive';
  end if;

  if payment_amount > 0 then
    insert into public.guest_payment_transactions (
      booking_id, amount, direction, payment_mode, paid_at, note, recorded_by
    )
    values (
      created_booking.id,
      payment_amount,
      'payment',
      coalesce((payload->>'payment_mode')::public.payment_mode, 'cash'),
      now(),
      'Initial payment recorded with booking',
      actor
    );
  end if;

  if coalesce((payload->>'commission_paid')::numeric, 0) > 0 and created_booking.agent_id is not null then
    insert into public.commission_payment_transactions (
      booking_id, agent_id, amount, payment_mode, paid_at, note, recorded_by
    )
    values (
      created_booking.id,
      created_booking.agent_id,
      (payload->>'commission_paid')::numeric,
      coalesce((payload->>'payment_mode')::public.payment_mode, 'cash'),
      now(),
      'Initial commission payment recorded with booking',
      actor
    );
  end if;

  return created_booking;
end;
$$;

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
begin
  reminder_time := ((new.checkin_date - 1) + time '18:00') at time zone 'Asia/Kolkata';
  reminder_eligible := new.checkin_date - booking_created_on >= 2;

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
        'samara_booking_confirmation_v2',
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

drop trigger if exists sync_booking_whatsapp on public.bookings;

create trigger sync_booking_whatsapp
after insert or update of
  status,
  checkin_date,
  checkout_date,
  phone_display,
  whatsapp_automation_enabled
on public.bookings
for each row execute function public.sync_booking_whatsapp_automations();
