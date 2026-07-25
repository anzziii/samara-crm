-- Allow the booking editor to correct the original advance and original
-- commission entry while keeping an explicit audit record of the correction.

create or replace function public.prevent_ledger_mutation()
returns trigger
language plpgsql
as $$
begin
  if current_setting('app.samara_ledger_correction', true) = 'on'
     and public.current_profile_role() in ('owner_admin', 'booking_staff') then
    if tg_op = 'DELETE' then
      return old;
    end if;
    return new;
  end if;

  raise exception 'Ledger transactions are immutable. Record a refund or discount instead.';
end;
$$;

create or replace function public.edit_booking_complete(
  p_booking_id uuid,
  payload jsonb,
  unit_codes text[],
  allow_category_mix boolean default false,
  category_mix_reason text default null
)
returns public.bookings
language plpgsql
security definer
set search_path = public
as $$
declare
  actor uuid := auth.uid();
  actor_mail citext;
  updated_booking public.bookings;
  target_advance numeric := coalesce((payload->>'initial_payment')::numeric, 0);
  target_commission_paid numeric := coalesce((payload->>'commission_paid')::numeric, 0);
  target_mode public.payment_mode := coalesce(
    nullif(payload->>'payment_mode', '')::public.payment_mode,
    'upi'
  );
  initial_guest_id uuid;
  initial_commission_id uuid;
  previous_advance numeric := 0;
  previous_commission_paid numeric := 0;
begin
  if public.current_profile_role() not in ('owner_admin', 'booking_staff') then
    raise exception 'Not authorized';
  end if;
  if target_advance < 0 or target_commission_paid < 0 then
    raise exception 'Recorded amounts cannot be negative';
  end if;

  select public.update_booking(
    p_booking_id,
    payload,
    unit_codes,
    allow_category_mix,
    category_mix_reason
  ) into updated_booking;

  if target_advance > updated_booking.total_amount then
    raise exception 'Advance received cannot be greater than the booking total';
  end if;
  if updated_booking.agent_id is null and target_commission_paid > 0 then
    raise exception 'A direct booking cannot have an agent commission payment';
  end if;
  if target_commission_paid > updated_booking.commission_fixed then
    raise exception 'Commission paid cannot be greater than the fixed commission';
  end if;

  select id, amount
  into initial_guest_id, previous_advance
  from public.guest_payment_transactions
  where booking_id = p_booking_id
    and direction = 'payment'
    and (
      reference = 'INITIAL_ADVANCE'
      or note in (
        'Initial payment recorded with booking',
        'Initial advance corrected in booking editor'
      )
    )
  order by created_at
  limit 1
  for update;

  select id, amount
  into initial_commission_id, previous_commission_paid
  from public.commission_payment_transactions
  where booking_id = p_booking_id
    and (
      reference = 'INITIAL_COMMISSION'
      or note in (
        'Initial commission payment recorded with booking',
        'Initial commission corrected in booking editor'
      )
    )
  order by created_at
  limit 1
  for update;

  perform set_config('app.samara_ledger_correction', 'on', true);

  if target_advance = 0 and initial_guest_id is not null then
    delete from public.guest_payment_transactions where id = initial_guest_id;
  elsif initial_guest_id is not null then
    update public.guest_payment_transactions
    set amount = target_advance,
        payment_mode = target_mode,
        note = 'Initial advance corrected in booking editor',
        reference = 'INITIAL_ADVANCE',
        recorded_by = actor
    where id = initial_guest_id;
  elsif target_advance > 0 then
    insert into public.guest_payment_transactions (
      booking_id, amount, direction, payment_mode, note, reference, recorded_by
    )
    values (
      p_booking_id, target_advance, 'payment', target_mode,
      'Initial advance corrected in booking editor', 'INITIAL_ADVANCE', actor
    );
  end if;

  if target_commission_paid = 0 and initial_commission_id is not null then
    delete from public.commission_payment_transactions where id = initial_commission_id;
  elsif initial_commission_id is not null then
    update public.commission_payment_transactions
    set agent_id = updated_booking.agent_id,
        amount = target_commission_paid,
        payment_mode = target_mode,
        note = 'Initial commission corrected in booking editor',
        reference = 'INITIAL_COMMISSION',
        recorded_by = actor
    where id = initial_commission_id;
  elsif target_commission_paid > 0 then
    insert into public.commission_payment_transactions (
      booking_id, agent_id, amount, payment_mode, note, reference, recorded_by
    )
    values (
      p_booking_id, updated_booking.agent_id, target_commission_paid, target_mode,
      'Initial commission corrected in booking editor', 'INITIAL_COMMISSION', actor
    );
  end if;

  perform set_config('app.samara_ledger_correction', 'off', true);

  select email into actor_mail from public.profiles where id = actor;
  if previous_advance is distinct from target_advance
     or previous_commission_paid is distinct from target_commission_paid then
    insert into public.audit_events (
      entity_type, entity_id, action, before_data, after_data, reason, actor_id, actor_email
    )
    values (
      'booking',
      p_booking_id::text,
      'initial_financials_corrected',
      jsonb_build_object(
        'initial_payment', coalesce(previous_advance, 0),
        'commission_paid', coalesce(previous_commission_paid, 0)
      ),
      jsonb_build_object(
        'initial_payment', target_advance,
        'commission_paid', target_commission_paid,
        'payment_mode', target_mode
      ),
      'Corrected through booking editor',
      actor,
      actor_mail
    );
  end if;

  return updated_booking;
exception
  when others then
    perform set_config('app.samara_ledger_correction', 'off', true);
    raise;
end;
$$;

grant execute on function public.edit_booking_complete(uuid, jsonb, text[], boolean, text)
to authenticated;

create or replace view public.booking_financials
with (security_invoker = true)
as
select
  b.id,
  b.reference,
  b.total_amount,
  coalesce(sum(p.amount) filter (where p.direction = 'payment'), 0)::numeric(12,2) as collected_amount,
  greatest(
    0,
    b.total_amount - coalesce(sum(p.amount), 0)
  )::numeric(12,2) as guest_balance
from public.bookings b
left join public.guest_payment_transactions p on p.booking_id = b.id
group by b.id;
