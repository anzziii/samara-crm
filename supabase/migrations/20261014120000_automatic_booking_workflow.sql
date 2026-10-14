-- Owner-controlled routine stay and payment recording. Both settings start off.
alter table public.resort_settings
  add column auto_stay_status boolean not null default false,
  add column auto_guest_payment boolean not null default false,
  add column auto_stay_enabled_at timestamptz,
  add column auto_payment_enabled_at timestamptz;

create unique index guest_automatic_receipt_once
on public.guest_payment_transactions (booking_id)
where reference = 'AUTO_GUEST_BALANCE';

-- Serialize payment inserts with automation so an advance/refund cannot race
-- the automatic balance calculation. Does not change ledger permissions.
create function public.lock_guest_payment_booking()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform 1 from public.bookings where id = new.booking_id for update;
  return new;
end;
$$;
revoke all on function public.lock_guest_payment_booking() from public, anon, authenticated;
create trigger guest_payment_booking_lock before insert on public.guest_payment_transactions
for each row execute function public.lock_guest_payment_booking();

-- Write automation reasons at creation time; status history stays immutable.
create or replace function public.record_booking_events()
returns trigger language plpgsql security definer set search_path = public as $$
declare actor_mail citext;
  automation_reason text := nullif(current_setting('app.samara_automation_reason', true), '');
begin
  select email into actor_mail from public.profiles where id = auth.uid();
  if tg_op = 'INSERT' then
    insert into public.booking_status_events (booking_id, old_status, new_status, actor_id)
    values (new.id, null, new.status, auth.uid());
    insert into public.audit_events (entity_type, entity_id, action, after_data, actor_id, actor_email)
    values ('booking', new.id::text, 'created', to_jsonb(new), auth.uid(), actor_mail);
  elsif to_jsonb(old) is distinct from to_jsonb(new) then
    insert into public.audit_events (entity_type, entity_id, action, before_data, after_data, reason, actor_id, actor_email)
    values ('booking', new.id::text, case when automation_reason is null then 'updated' else 'automatic_stay_update' end,
      to_jsonb(old), to_jsonb(new), automation_reason, auth.uid(), actor_mail);
    if old.status is distinct from new.status then
      insert into public.booking_status_events (booking_id, old_status, new_status, reason, actor_id)
      values (new.id, old.status, new.status,
        coalesce(automation_reason, new.cancellation_reason, new.mix_override_reason), auth.uid());
    end if;
  end if;
  return new;
end;
$$;

create function public.run_booking_automation()
returns integer language plpgsql security definer set search_path = public as $$
declare
  config public.resort_settings%rowtype;
  booking public.bookings%rowtype;
  arrival_at timestamptz;
  departure_at timestamptz;
  remaining numeric;
  receipt_id uuid;
  changes integer := 0;
  run_id uuid;
begin
  -- Cron and a settings save may overlap; only one worker may settle a booking.
  if not pg_try_advisory_xact_lock(14102026, 1200) then return 0; end if;
  select * into config from public.resort_settings where id = true;
  if not config.auto_stay_status and not config.auto_guest_payment then return 0; end if;
  insert into public.scheduled_job_runs(job_name, status)
  values ('automatic-booking-workflow', 'running') returning id into run_id;

  for booking in
    select b.* from public.bookings b
    where b.status in ('confirmed', 'checked_in', 'checked_out')
      and (b.checkin_date + config.check_in_time) at time zone config.timezone <= now()
      and (
        (config.auto_stay_status and b.status <> 'checked_out'
          and (b.checkout_date + config.check_out_time) at time zone config.timezone >= config.auto_stay_enabled_at)
        or (config.auto_guest_payment
          and (b.checkout_date + config.check_out_time) at time zone config.timezone >= config.auto_payment_enabled_at
          and not exists(select 1 from public.guest_payment_transactions p
            where p.booking_id = b.id and p.reference = 'AUTO_GUEST_BALANCE'))
      )
    order by b.id for update of b skip locked
  loop
    arrival_at := (booking.checkin_date + config.check_in_time) at time zone config.timezone;
    departure_at := (booking.checkout_date + config.check_out_time) at time zone config.timezone;
    if config.auto_guest_payment and departure_at >= config.auto_payment_enabled_at then
      select greatest(0, booking.total_amount
        - greatest(0, coalesce(sum(p.amount) filter(where p.direction = 'payment'), 0)
          - coalesce(sum(p.amount) filter(where p.direction = 'reversal'), 0))
        - coalesce(sum(p.amount) filter(where p.direction in ('refund', 'adjustment')), 0))
      into remaining from public.guest_payment_transactions p where p.booking_id = booking.id;
      if remaining > 0 then
        insert into public.guest_payment_transactions
          (booking_id, amount, direction, payment_mode, note, reference, recorded_by)
        values (booking.id, remaining, 'payment', 'other',
          'Automatically recorded as received at check-in; not bank-verified.',
          'AUTO_GUEST_BALANCE', coalesce(config.updated_by, booking.created_by))
        on conflict (booking_id) where reference = 'AUTO_GUEST_BALANCE' do nothing
        returning id into receipt_id;
        if receipt_id is not null then
          changes := changes + 1;
          insert into public.audit_events(entity_type, entity_id, action, after_data, reason, actor_id)
          values ('booking', booking.id::text, 'automatic_payment_recorded',
            jsonb_build_object('transaction_id', receipt_id, 'amount', remaining),
            'Owner enabled automatic payment recording at check-in.', config.updated_by);
        end if;
      end if;
    end if;
    if config.auto_stay_status and departure_at >= config.auto_stay_enabled_at then
      if booking.status = 'confirmed' then
        perform set_config('app.samara_automation_reason', 'Automatic check-in at the scheduled property time.', true);
        update public.bookings set status = 'checked_in' where id = booking.id;
        changes := changes + 1;
      end if;
      if departure_at <= now() and booking.status in ('confirmed', 'checked_in') then
        perform set_config('app.samara_automation_reason', 'Automatic check-out at the scheduled property time.', true);
        update public.bookings set status = 'checked_out' where id = booking.id;
        changes := changes + 1;
      end if;
      perform set_config('app.samara_automation_reason', '', true);
    end if;
  end loop;
  update public.scheduled_job_runs set status = 'succeeded', finished_at = now(), processed_count = changes where id = run_id;
  return changes;
end;
$$;
revoke all on function public.run_booking_automation() from public, anon, authenticated;

create function public.set_booking_automation_settings(p_auto_stay boolean, p_auto_payment boolean)
returns public.resort_settings language plpgsql security definer set search_path = public as $$
declare result public.resort_settings;
begin
  if auth.uid() is null or public.current_profile_role() is distinct from 'owner_admin'::public.app_role then
    raise exception 'Only the owner can change booking automation settings.' using errcode = '42501';
  end if;
  if p_auto_stay is null or p_auto_payment is null then raise exception 'Choose both automation settings.'; end if;
  update public.resort_settings set
    auto_stay_enabled_at = case when p_auto_stay and not auto_stay_status then now() else auto_stay_enabled_at end,
    auto_payment_enabled_at = case when p_auto_payment and not auto_guest_payment then now() else auto_payment_enabled_at end,
    auto_stay_status = p_auto_stay,
    auto_guest_payment = p_auto_payment,
    updated_by = auth.uid(), updated_at = now()
  where id = true returning * into result;
  insert into public.audit_events(entity_type, entity_id, action, after_data, actor_id)
  values ('settings', 'resort', 'booking_automation_settings',
    jsonb_build_object('auto_stay_status', p_auto_stay, 'auto_guest_payment', p_auto_payment), auth.uid());
  return result;
end;
$$;
revoke all on function public.set_booking_automation_settings(boolean, boolean) from public, anon;
grant execute on function public.set_booking_automation_settings(boolean, boolean) to authenticated;

-- Separate database schedule: runs with no phones/app open and no WhatsApp sends.
select cron.schedule('samara-booking-workflow', '*/5 * * * *', 'select public.run_booking_automation();');
