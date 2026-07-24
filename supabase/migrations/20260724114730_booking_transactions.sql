create or replace function public.has_category_mix(
  p_category public.booking_category,
  p_checkin date,
  p_checkout date,
  p_exclude_booking uuid default null
)
returns boolean
language sql
stable
security invoker
as $$
  select exists (
    select 1
    from public.bookings b
    where b.id is distinct from p_exclude_booking
      and b.status in ('confirmed', 'checked_in')
      and b.checkin_date < p_checkout
      and b.checkout_date > p_checkin
      and ((p_category = 'bachelors' and b.category <> 'bachelors')
        or (p_category <> 'bachelors' and b.category = 'bachelors'))
  );
$$;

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

create or replace function public.update_booking(
  p_booking_id uuid,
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
  current_booking public.bookings;
  updated_booking public.bookings;
  checkin_value date;
  checkout_value date;
  category_value public.booking_category;
  selected_count integer;
  expected_count integer := coalesce(array_length(unit_codes, 1), 0);
begin
  if public.current_profile_role() not in ('owner_admin', 'booking_staff') then
    raise exception 'Not authorized';
  end if;
  select * into current_booking from public.bookings where id = p_booking_id for update;
  if not found then raise exception 'Booking not found'; end if;

  checkin_value := coalesce(nullif(payload->>'checkin_date', '')::date, current_booking.checkin_date);
  checkout_value := coalesce(nullif(payload->>'checkout_date', '')::date, current_booking.checkout_date);
  category_value := coalesce(nullif(payload->>'category', '')::public.booking_category, current_booking.category);

  if checkout_value <= checkin_value then raise exception 'Check-out must be after check-in'; end if;
  if expected_count < 1 then raise exception 'Select at least one unit'; end if;
  if public.has_category_mix(category_value, checkin_value, checkout_value, p_booking_id)
     and not allow_category_mix then
    raise exception 'CATEGORY_MIX_CONFIRMATION_REQUIRED';
  end if;
  if allow_category_mix and nullif(trim(category_mix_reason), '') is null then
    raise exception 'A category-mixing override reason is required';
  end if;

  delete from public.booking_units where booking_id = p_booking_id;

  update public.bookings
  set guest_name = coalesce(nullif(trim(payload->>'guest_name'), ''), guest_name),
      phone_display = coalesce(nullif(trim(payload->>'phone'), ''), phone_display),
      city = case when payload ? 'city' then nullif(trim(payload->>'city'), '') else city end,
      category = category_value,
      checkin_date = checkin_value,
      checkout_date = checkout_value,
      adults = coalesce(nullif(payload->>'adults', '')::integer, adults),
      children = coalesce(nullif(payload->>'children', '')::integer, children),
      pricing_type = coalesce(nullif(payload->>'pricing_type', '')::public.pricing_type, pricing_type),
      rate_amount = case when payload ? 'rate_amount' then nullif(payload->>'rate_amount', '')::numeric else rate_amount end,
      pricing_multiplier = coalesce(nullif(payload->>'pricing_multiplier', '')::numeric, pricing_multiplier),
      total_amount = coalesce(nullif(payload->>'total_amount', '')::numeric, total_amount),
      breakfast = coalesce(nullif(payload->>'breakfast', '')::public.breakfast_option, breakfast),
      source = coalesce(nullif(payload->>'source', '')::public.booking_source, source),
      agent_id = case when payload ? 'agent_id' then nullif(payload->>'agent_id', '')::uuid else agent_id end,
      commission_fixed = coalesce(nullif(payload->>'commission_fixed', '')::numeric, commission_fixed),
      notes = case when payload ? 'notes' then nullif(trim(payload->>'notes'), '') else notes end,
      mix_override_reason = case when allow_category_mix then trim(category_mix_reason) else mix_override_reason end,
      updated_by = actor
  where id = p_booking_id
  returning * into updated_booking;

  insert into public.booking_units (booking_id, unit_id, checkin_date, checkout_date, status)
  select updated_booking.id, u.id, updated_booking.checkin_date, updated_booking.checkout_date, updated_booking.status
  from public.units u
  where u.code = any(unit_codes) and u.is_active = true;

  get diagnostics selected_count = row_count;
  if selected_count <> expected_count then
    raise exception 'One or more selected units are invalid or inactive';
  end if;

  return updated_booking;
end;
$$;

create or replace function public.change_booking_status(
  p_booking_id uuid,
  p_new_status public.booking_status,
  p_reason text default null
)
returns public.bookings
language plpgsql
security invoker
set search_path = public
as $$
declare
  actor uuid := auth.uid();
  changed public.bookings;
begin
  if public.current_profile_role() not in ('owner_admin', 'booking_staff') then
    raise exception 'Not authorized';
  end if;
  if p_new_status = 'cancelled' and nullif(trim(p_reason), '') is null then
    p_reason := 'Cancelled by staff';
  end if;
  update public.bookings
  set status = p_new_status,
      cancellation_reason = case when p_new_status = 'cancelled' then trim(p_reason) else null end,
      block_type = case when p_new_status = 'blocked' then coalesce(block_type, '24_hours') else null end,
      block_expires_at = case
        when p_new_status = 'blocked' then coalesce(block_expires_at, now() + interval '24 hours')
        else null
      end,
      updated_by = actor
  where id = p_booking_id
  returning * into changed;
  if not found then raise exception 'Booking not found'; end if;
  return changed;
end;
$$;

create or replace function public.create_public_availability_link(p_name text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  raw_token text;
begin
  if public.current_profile_role() <> 'owner_admin' then
    raise exception 'Not authorized';
  end if;
  raw_token := encode(extensions.gen_random_bytes(24), 'hex');
  insert into public.public_share_tokens (name, token_hash, created_by)
  values (
    coalesce(nullif(trim(p_name), ''), 'Agent availability'),
    encode(extensions.digest(convert_to(raw_token, 'UTF8'), 'sha256'), 'hex'),
    auth.uid()
  );
  return raw_token;
end;
$$;

grant execute on function public.has_category_mix(public.booking_category, date, date, uuid) to authenticated;
grant execute on function public.create_booking(jsonb, text[], boolean, text) to authenticated;
grant execute on function public.update_booking(uuid, jsonb, text[], boolean, text) to authenticated;
grant execute on function public.change_booking_status(uuid, public.booking_status, text) to authenticated;
grant execute on function public.create_public_availability_link(text) to authenticated;
