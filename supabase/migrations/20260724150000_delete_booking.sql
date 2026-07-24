create or replace function public.prevent_ledger_mutation()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'DELETE'
     and current_setting('app.allow_booking_delete', true) = 'true' then
    return old;
  end if;

  raise exception 'Ledger transactions are immutable. Record a refund or adjustment instead.';
end;
$$;

create or replace function public.delete_booking_admin(
  p_booking_id uuid,
  p_actor_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking public.bookings%rowtype;
  v_actor public.profiles%rowtype;
  v_storage_paths text[];
begin
  select *
  into v_actor
  from public.profiles
  where id = p_actor_id
    and is_active = true;

  if not found or v_actor.role <> 'owner_admin' then
    raise exception 'Only an active owner administrator can delete a booking.';
  end if;

  select *
  into v_booking
  from public.bookings
  where id = p_booking_id
  for update;

  if not found then
    raise exception 'Booking not found.';
  end if;

  select coalesce(array_agg(storage_path order by version_number), array[]::text[])
  into v_storage_paths
  from public.confirmation_versions
  where booking_id = p_booking_id;

  insert into public.audit_events (
    entity_type,
    entity_id,
    action,
    before_data,
    reason,
    actor_id,
    actor_email
  )
  values (
    'booking',
    p_booking_id::text,
    'deleted',
    to_jsonb(v_booking),
    'Permanently deleted by owner administrator',
    p_actor_id,
    v_actor.email
  );

  perform set_config('app.allow_booking_delete', 'true', true);
  delete from public.guest_payment_transactions where booking_id = p_booking_id;
  delete from public.commission_payment_transactions where booking_id = p_booking_id;
  delete from public.booking_status_events where booking_id = p_booking_id;
  delete from public.confirmation_versions where booking_id = p_booking_id;
  delete from public.booking_units where booking_id = p_booking_id;
  delete from public.bookings where id = p_booking_id;

  return jsonb_build_object(
    'reference', v_booking.reference,
    'storage_paths', to_jsonb(v_storage_paths)
  );
end;
$$;

revoke all on function public.delete_booking_admin(uuid, uuid) from public;
revoke all on function public.delete_booking_admin(uuid, uuid) from anon;
revoke all on function public.delete_booking_admin(uuid, uuid) from authenticated;
grant execute on function public.delete_booking_admin(uuid, uuid) to service_role;
