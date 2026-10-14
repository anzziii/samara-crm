-- Integration tests on an isolated local database with the actual migrations.
begin;
insert into public.approved_users(email, role, is_active) values ('owner@example.invalid', 'owner_admin', true), ('staff@example.invalid', 'booking_staff', true);
insert into auth.users(id, email) values ('00000000-0000-0000-0000-000000000001', 'owner@example.invalid'), ('00000000-0000-0000-0000-000000000002', 'staff@example.invalid');
select set_config('test.actor', '00000000-0000-0000-0000-000000000001', true);

create function pg_temp.booking(p_in date, p_out date, p_status public.booking_status default 'confirmed', p_total numeric default 1000)
returns uuid language plpgsql as $$declare result uuid; begin
  insert into public.bookings(guest_name, phone_display, phone_normalized, category, checkin_date, checkout_date, nights, adults, children, pricing_type, total_amount, status, block_type, block_expires_at, created_by, updated_by, whatsapp_automation_enabled)
  values ('Automation fixture', '9000000000', '9000000000', 'family', p_in, p_out, p_out-p_in, 2, 0, 'custom', p_total, p_status,
    case when p_status = 'blocked' then '24_hours'::public.block_type end,
    case when p_status = 'blocked' then now()+interval '1 day' end, auth.uid(), auth.uid(), false) returning id into result;
  return result;
end; $$;

do $$declare
  arrival uuid;
  future_booking uuid;
  expired uuid;
  cancelled uuid;
  blocked uuid;
  departing uuid;
  reversed_booking uuid;
  payment_only uuid;
  status_only uuid;
  fully_paid uuid;
  zero_booking uuid;
  first_receipt uuid;
  before_count integer;
  today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  arrival := pg_temp.booking(today-1, today+1);
  future_booking := pg_temp.booking(today+2, today+3);
  expired := pg_temp.booking(today-3, today-2);
  cancelled := pg_temp.booking(today-1, today+1, 'cancelled');
  blocked := pg_temp.booking(today-1, today+1, 'blocked');
  fully_paid := pg_temp.booking(today-1, today+1);
  zero_booking := pg_temp.booking(today-1, today+1, 'confirmed', 0);
  if public.run_booking_automation() <> 0 then raise exception 'Disabled settings changed records'; end if;

  perform public.set_booking_automation_settings(true, true);
  -- Use an elapsed arrival, with departure after activation, for all wall clocks.
  insert into public.guest_payment_transactions(booking_id, amount, direction, payment_mode, recorded_by)
  values (arrival, 200, 'payment', 'upi', auth.uid()), (arrival, 50, 'adjustment', 'other', auth.uid()), (arrival, 25, 'refund', 'other', auth.uid()), (fully_paid, 1000, 'payment', 'cash', auth.uid());
  perform set_config('test.actor', '', true);
  perform public.run_booking_automation();
  if (select status from public.bookings where id=arrival) <> 'checked_in' then raise exception 'Arrival not checked in'; end if;
  if (select amount from public.guest_payment_transactions where booking_id=arrival and reference='AUTO_GUEST_BALANCE') <> 725 then raise exception 'Advance/refund/discount calculation failed'; end if;
  if exists(select 1 from public.guest_payment_transactions where booking_id in (future_booking, expired, cancelled, blocked, fully_paid, zero_booking) and reference='AUTO_GUEST_BALANCE') then raise exception 'Ineligible/paid/zero booking got an automatic receipt'; end if;
  if (select status from public.bookings where id=expired) <> 'confirmed' then raise exception 'Historical status changed'; end if;
  if not exists(select 1 from public.booking_status_events where booking_id=arrival and new_status='checked_in' and reason like 'Automatic%') then raise exception 'Automation not labelled in immutable history'; end if;
  select count(*) into before_count from public.guest_payment_transactions;
  perform public.run_booking_automation();
  if (select count(*) from public.guest_payment_transactions) <> before_count then raise exception 'Repeated run duplicated receipts'; end if;

  -- A manual reversal/refund must never be silently replaced by another receipt.
  select id into first_receipt from public.guest_payment_transactions where booking_id=arrival and reference='AUTO_GUEST_BALANCE';
  perform set_config('test.actor', '00000000-0000-0000-0000-000000000001', true);
  perform public.reverse_guest_payment(first_receipt, 'Automation test reversal');
  insert into public.guest_payment_transactions(booking_id, amount, direction, payment_mode, recorded_by) values (arrival, 100, 'refund', 'upi', auth.uid());
  select count(*) into before_count from public.guest_payment_transactions;
  perform set_config('test.actor', '', true);
  perform public.run_booking_automation();
  if (select count(*) from public.guest_payment_transactions) <> before_count then raise exception 'Reversal/refund caused another automatic receipt'; end if;

  perform set_config('test.actor', '00000000-0000-0000-0000-000000000001', true);
  -- Simulate an overdue stay eligible since automation was enabled, independent of the test clock.
  departing := pg_temp.booking(today-2, today-1);
  update public.resort_settings set auto_stay_enabled_at=now()-interval '4 days', auto_payment_enabled_at=now()-interval '4 days';
  perform set_config('test.actor', '', true);
  perform public.run_booking_automation();
  if (select status from public.bookings where id=departing) <> 'checked_out' then raise exception 'Overdue stay not checked out'; end if;
  if (select count(*) from public.booking_status_events where booking_id=departing and reason like 'Automatic%') <> 2 then raise exception 'Catch-up missed check-in/out events'; end if;

  perform set_config('test.actor', '00000000-0000-0000-0000-000000000001', true);
  perform public.set_booking_automation_settings(false, true);
  payment_only := pg_temp.booking(today-1, today+1);
  perform set_config('test.actor', '', true);
  perform public.run_booking_automation();
  if (select status from public.bookings where id=payment_only) <> 'confirmed' then raise exception 'Payment-only mode changed status'; end if;
  if not exists(select 1 from public.guest_payment_transactions where booking_id=payment_only and reference='AUTO_GUEST_BALANCE') then raise exception 'Independent payment setting failed'; end if;

  perform set_config('test.actor', '00000000-0000-0000-0000-000000000001', true);
  perform public.set_booking_automation_settings(true, false);
  status_only := pg_temp.booking(today-1, today+1);
  perform set_config('test.actor', '', true);
  perform public.run_booking_automation();
  if (select status from public.bookings where id=status_only) <> 'checked_in' then raise exception 'Independent stay setting failed'; end if;
  if exists(select 1 from public.guest_payment_transactions where booking_id=status_only) then raise exception 'Status-only mode inserted money'; end if;

  perform set_config('test.actor', '00000000-0000-0000-0000-000000000002', true);
  begin
    perform public.set_booking_automation_settings(true, true);
    raise exception 'Staff changed owner settings';
  exception when insufficient_privilege then null;
  end;
  if has_function_privilege('authenticated', 'public.run_booking_automation()', 'execute') then raise exception 'Worker can be run by a staff client'; end if;
  raise notice 'PASS: defaults, eligibility, amounts, refunds, reversals, idempotency, catch-up, independent switches, audit labels and permissions';
end; $$;
rollback;
