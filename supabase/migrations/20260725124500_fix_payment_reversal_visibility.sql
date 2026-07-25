create or replace function public.reverse_guest_payment(
  p_payment_id uuid,
  p_note text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  original_payment public.guest_payment_transactions%rowtype;
  reversal_id uuid;
begin
  if auth.uid() is null
    or public.current_profile_role() not in ('owner_admin', 'booking_staff')
  then
    raise exception 'You do not have permission to reverse payment receipts.'
      using errcode = '42501';
  end if;

  select *
  into original_payment
  from public.guest_payment_transactions
  where id = p_payment_id
    and direction = 'payment'
  for update;

  if not found then
    raise exception 'The payment receipt was not found.';
  end if;

  if exists (
    select 1
    from public.guest_payment_transactions
    where booking_id = original_payment.booking_id
      and direction = 'reversal'
      and reference = original_payment.id::text
  ) then
    raise exception 'This payment receipt has already been reversed.';
  end if;

  insert into public.guest_payment_transactions (
    booking_id,
    amount,
    direction,
    payment_mode,
    note,
    reference,
    recorded_by
  )
  values (
    original_payment.booking_id,
    original_payment.amount,
    'reversal',
    original_payment.payment_mode,
    coalesce(nullif(trim(p_note), ''), 'Payment receipt reversed'),
    original_payment.id::text,
    auth.uid()
  )
  returning id into reversal_id;

  return reversal_id;
end;
$$;

revoke all on function public.reverse_guest_payment(uuid, text) from public;
revoke all on function public.reverse_guest_payment(uuid, text) from anon;
grant execute on function public.reverse_guest_payment(uuid, text) to authenticated;
