create or replace function public.reverse_guest_payment(
  p_payment_id uuid,
  p_note text default null
)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  original_payment public.guest_payment_transactions%rowtype;
  reversal_id uuid;
begin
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

grant execute on function public.reverse_guest_payment(uuid, text) to authenticated;

create or replace view public.booking_financials
with (security_invoker = true)
as
select
  b.id,
  b.reference,
  b.total_amount,
  greatest(
    0,
    coalesce(sum(p.amount) filter (where p.direction = 'payment'), 0)
      - coalesce(sum(p.amount) filter (where p.direction = 'reversal'), 0)
  )::numeric(12,2) as collected_amount,
  greatest(
    0,
    b.total_amount
      - coalesce(sum(p.amount) filter (where p.direction = 'payment'), 0)
      + coalesce(sum(p.amount) filter (where p.direction = 'reversal'), 0)
      - coalesce(sum(p.amount) filter (where p.direction in ('refund', 'adjustment')), 0)
  )::numeric(12,2) as guest_balance
from public.bookings b
left join public.guest_payment_transactions p on p.booking_id = b.id
group by b.id;
