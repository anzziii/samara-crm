-- The complete-booking editor replaced this trigger function and accidentally
-- dropped the narrowly scoped flag used by delete_booking_admin. Restore both
-- authorized maintenance paths while keeping direct ledger mutations blocked.

create or replace function public.prevent_ledger_mutation()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'DELETE'
     and current_setting('app.allow_booking_delete', true) = 'true' then
    return old;
  end if;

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
