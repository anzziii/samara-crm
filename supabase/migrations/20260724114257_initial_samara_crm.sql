-- Samara CRM / SBS 2.0
-- Clean production schema. No legacy booking data is imported.

create extension if not exists pgcrypto;
create extension if not exists btree_gist;
create extension if not exists citext;

create type public.app_role as enum ('owner_admin', 'booking_staff', 'owner_viewer');
create type public.booking_category as enum ('family', 'bachelors', 'couple', 'group', 'corporate');
create type public.booking_status as enum ('confirmed', 'blocked', 'cancelled', 'checked_in', 'checked_out');
create type public.pricing_type as enum ('per_room', 'per_person', 'custom');
create type public.booking_source as enum ('direct', 'agent');
create type public.payment_direction as enum ('payment', 'refund', 'adjustment');
create type public.payment_mode as enum ('cash', 'upi', 'bank_transfer', 'card', 'other');
create type public.breakfast_option as enum ('included', 'not_included');
create type public.block_type as enum ('24_hours', '3_days');
create type public.confirmation_state as enum ('current', 'superseded');
create type public.job_status as enum ('running', 'succeeded', 'failed');

create table public.approved_users (
  email citext primary key,
  role public.app_role not null,
  display_name text,
  is_active boolean not null default true,
  invited_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email citext not null unique,
  full_name text,
  role public.app_role not null default 'booking_staff',
  is_active boolean not null default false,
  last_sign_in_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.units (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  unit_type text not null check (unit_type in ('1BH', '2BH')),
  bedrooms smallint not null check (bedrooms > 0),
  capacity smallint not null check (capacity > 0),
  has_ac boolean not null default true,
  weekday_rate numeric(12,2) not null default 0 check (weekday_rate >= 0),
  weekend_rate numeric(12,2) not null default 0 check (weekend_rate >= 0),
  sort_order smallint not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.resort_settings (
  id boolean primary key default true check (id),
  resort_name text not null default 'Samara Resort',
  location text not null default 'Vythiri, Wayanad, Kerala',
  timezone text not null default 'Asia/Kolkata',
  check_in_time time not null default '14:00',
  check_out_time time not null default '11:00',
  contact_phone text not null default '6399575757',
  caretaker_name text not null default 'Saheer',
  caretaker_phone text not null default '+91 90618 47415',
  map_url text not null default 'https://maps.app.goo.gl/Epr8788jmKGwm6e66?g_st=ipc',
  confirmation_terms jsonb not null default '[]'::jsonb,
  pdf_footer text not null default 'Have a great stay at Samara · Safe travels',
  updated_by uuid references auth.users(id),
  updated_at timestamptz not null default now()
);

create table public.amenities (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  group_name text not null check (group_name in ('Indoor', 'Outdoor', 'Evening', 'General')),
  is_extra_charge boolean not null default false,
  charge_amount numeric(12,2),
  is_active boolean not null default true,
  sort_order smallint not null default 0,
  check (not is_extra_charge or charge_amount is not null)
);

create table public.agents (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  normalized_name text generated always as (lower(regexp_replace(trim(name), '\s+', ' ', 'g'))) stored,
  phone text,
  email citext,
  notes text,
  is_active boolean not null default true,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (normalized_name)
);

create sequence public.booking_reference_seq start 1;

create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,
  guest_name text not null check (char_length(trim(guest_name)) >= 2),
  phone_display text not null,
  phone_normalized text not null,
  city text,
  category public.booking_category not null,
  checkin_date date not null,
  checkout_date date not null,
  nights integer not null check (nights > 0),
  adults integer not null default 1 check (adults >= 0),
  children integer not null default 0 check (children >= 0),
  pricing_type public.pricing_type not null,
  rate_amount numeric(12,2) check (rate_amount is null or rate_amount >= 0),
  pricing_multiplier numeric(12,2) not null default 1 check (pricing_multiplier > 0),
  total_amount numeric(12,2) not null check (total_amount >= 0),
  breakfast public.breakfast_option not null default 'included',
  source public.booking_source not null default 'direct',
  agent_id uuid references public.agents(id),
  commission_fixed numeric(12,2) not null default 0 check (commission_fixed >= 0),
  status public.booking_status not null,
  block_type public.block_type,
  block_expires_at timestamptz,
  cancellation_reason text,
  notes text,
  mix_override_reason text,
  created_by uuid not null references auth.users(id),
  updated_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version integer not null default 1,
  check (checkout_date > checkin_date),
  check (nights = checkout_date - checkin_date),
  check ((source = 'agent' and agent_id is not null) or (source = 'direct' and agent_id is null)),
  check ((status = 'blocked' and block_type is not null and block_expires_at is not null) or status <> 'blocked')
);

create index bookings_reference_idx on public.bookings (reference);
create index bookings_phone_idx on public.bookings (phone_normalized);
create index bookings_guest_name_idx on public.bookings using gin (to_tsvector('simple', guest_name));
create index bookings_checkin_idx on public.bookings (checkin_date);
create index bookings_status_idx on public.bookings (status);
create index bookings_agent_idx on public.bookings (agent_id);

create table public.booking_units (
  booking_id uuid not null references public.bookings(id) on delete cascade,
  unit_id uuid not null references public.units(id),
  checkin_date date not null,
  checkout_date date not null,
  status public.booking_status not null,
  primary key (booking_id, unit_id),
  check (checkout_date > checkin_date),
  exclude using gist (
    unit_id with =,
    daterange(checkin_date, checkout_date, '[)') with &&
  ) where (status in ('confirmed', 'blocked', 'checked_in'))
    deferrable initially immediate
);

create index booking_units_dates_idx on public.booking_units (checkin_date, checkout_date);

create table public.guest_payment_transactions (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id) on delete restrict,
  amount numeric(12,2) not null check (amount > 0),
  direction public.payment_direction not null,
  payment_mode public.payment_mode not null,
  paid_at timestamptz not null default now(),
  note text,
  reference text,
  recorded_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);

create index guest_payments_booking_idx on public.guest_payment_transactions (booking_id, paid_at);

create table public.commission_payment_transactions (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id) on delete restrict,
  agent_id uuid not null references public.agents(id) on delete restrict,
  amount numeric(12,2) not null check (amount > 0),
  payment_mode public.payment_mode not null,
  paid_at timestamptz not null default now(),
  note text,
  reference text,
  recorded_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);

create index commission_payments_booking_idx on public.commission_payment_transactions (booking_id, paid_at);
create index commission_payments_agent_idx on public.commission_payment_transactions (agent_id, paid_at);

create table public.booking_status_events (
  id bigint generated always as identity primary key,
  booking_id uuid not null references public.bookings(id) on delete restrict,
  old_status public.booking_status,
  new_status public.booking_status not null,
  reason text,
  actor_id uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create index booking_status_events_booking_idx on public.booking_status_events (booking_id, created_at);

create table public.audit_events (
  id bigint generated always as identity primary key,
  entity_type text not null,
  entity_id text not null,
  action text not null,
  before_data jsonb,
  after_data jsonb,
  reason text,
  actor_id uuid references auth.users(id),
  actor_email citext,
  created_at timestamptz not null default now()
);

create index audit_events_entity_idx on public.audit_events (entity_type, entity_id, created_at);
create index audit_events_created_idx on public.audit_events (created_at desc);

create table public.confirmation_versions (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id) on delete restrict,
  version_number integer not null check (version_number > 0),
  booking_version integer not null,
  booking_snapshot jsonb not null,
  storage_path text not null unique,
  state public.confirmation_state not null default 'current',
  generated_by uuid not null references auth.users(id),
  generated_at timestamptz not null default now(),
  share_token_hash text,
  share_expires_at timestamptz,
  unique (booking_id, version_number)
);

create index confirmation_versions_booking_idx on public.confirmation_versions (booking_id, version_number desc);

create table public.public_share_tokens (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  token_hash text not null unique,
  is_active boolean not null default true,
  expires_at timestamptz,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);

create table public.scheduled_job_runs (
  id uuid primary key default gen_random_uuid(),
  job_name text not null,
  status public.job_status not null,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  processed_count integer not null default 0,
  error_message text,
  metadata jsonb not null default '{}'::jsonb
);

create index scheduled_job_runs_name_idx on public.scheduled_job_runs (job_name, started_at desc);

create table public.operational_alerts (
  id uuid primary key default gen_random_uuid(),
  alert_type text not null,
  title text not null,
  message text not null,
  severity text not null check (severity in ('info', 'warning', 'error')),
  related_entity_type text,
  related_entity_id text,
  is_resolved boolean not null default false,
  resolved_by uuid references auth.users(id),
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger approved_users_updated_at before update on public.approved_users
for each row execute function public.set_updated_at();
create trigger profiles_updated_at before update on public.profiles
for each row execute function public.set_updated_at();
create trigger units_updated_at before update on public.units
for each row execute function public.set_updated_at();
create trigger agents_updated_at before update on public.agents
for each row execute function public.set_updated_at();

create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  approval public.approved_users%rowtype;
begin
  select * into approval from public.approved_users where email = new.email;
  insert into public.profiles (id, email, full_name, role, is_active, last_sign_in_at)
  values (
    new.id,
    new.email,
    coalesce(approval.display_name, new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name'),
    coalesce(approval.role, 'booking_staff'::public.app_role),
    coalesce(approval.is_active, false),
    now()
  )
  on conflict (id) do update set
    full_name = excluded.full_name,
    last_sign_in_at = now(),
    role = coalesce(approval.role, public.profiles.role),
    is_active = coalesce(approval.is_active, false);
  return new;
end;
$$;

create trigger on_auth_user_created
after insert or update of last_sign_in_at on auth.users
for each row execute function public.handle_new_auth_user();

create or replace function public.sync_approved_profile()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.profiles
  set role = new.role,
      is_active = new.is_active,
      full_name = coalesce(new.display_name, full_name),
      updated_at = now()
  where email = new.email;
  return new;
end;
$$;

create trigger approved_user_profile_sync
after insert or update on public.approved_users
for each row execute function public.sync_approved_profile();

create or replace function public.current_profile_role()
returns public.app_role
language sql
stable
security definer
set search_path = public
as $$
  select role from public.profiles where id = auth.uid() and is_active = true;
$$;

create or replace function public.is_active_user()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists(select 1 from public.profiles where id = auth.uid() and is_active = true);
$$;

create or replace function public.assign_booking_reference()
returns trigger
language plpgsql
as $$
begin
  if new.reference is null or new.reference = '' then
    new.reference := 'SAM-' || lpad(nextval('public.booking_reference_seq')::text, 6, '0');
  end if;
  return new;
end;
$$;

create trigger booking_reference_before_insert
before insert on public.bookings
for each row execute function public.assign_booking_reference();

create or replace function public.prepare_booking_write()
returns trigger
language plpgsql
as $$
begin
  new.nights := new.checkout_date - new.checkin_date;
  new.phone_normalized := regexp_replace(new.phone_display, '\D', '', 'g');
  if tg_op = 'UPDATE' then
    new.version := old.version + 1;
    new.updated_at := now();
    new.updated_by := coalesce(auth.uid(), new.updated_by);
  end if;
  return new;
end;
$$;

create trigger booking_prepare_write
before insert or update on public.bookings
for each row execute function public.prepare_booking_write();

create or replace function public.prepare_booking_unit()
returns trigger
language plpgsql
as $$
declare
  b public.bookings%rowtype;
begin
  select * into b from public.bookings where id = new.booking_id;
  new.checkin_date := b.checkin_date;
  new.checkout_date := b.checkout_date;
  new.status := b.status;
  return new;
end;
$$;

create trigger booking_unit_prepare
before insert or update of booking_id on public.booking_units
for each row execute function public.prepare_booking_unit();

create or replace function public.sync_booking_units()
returns trigger
language plpgsql
as $$
begin
  update public.booking_units
  set checkin_date = new.checkin_date,
      checkout_date = new.checkout_date,
      status = new.status
  where booking_id = new.id;
  return new;
end;
$$;

create trigger booking_units_sync
after update of checkin_date, checkout_date, status on public.bookings
for each row execute function public.sync_booking_units();

create or replace function public.record_booking_events()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  actor_mail citext;
begin
  select email into actor_mail from public.profiles where id = auth.uid();
  if tg_op = 'INSERT' then
    insert into public.booking_status_events (booking_id, old_status, new_status, actor_id)
    values (new.id, null, new.status, auth.uid());
    insert into public.audit_events (entity_type, entity_id, action, after_data, actor_id, actor_email)
    values ('booking', new.id::text, 'created', to_jsonb(new), auth.uid(), actor_mail);
  elsif to_jsonb(old) is distinct from to_jsonb(new) then
    insert into public.audit_events (entity_type, entity_id, action, before_data, after_data, actor_id, actor_email)
    values ('booking', new.id::text, 'updated', to_jsonb(old), to_jsonb(new), auth.uid(), actor_mail);
    if old.status is distinct from new.status then
      insert into public.booking_status_events (booking_id, old_status, new_status, reason, actor_id)
      values (new.id, old.status, new.status, coalesce(new.cancellation_reason, new.mix_override_reason), auth.uid());
    end if;
  end if;
  return new;
end;
$$;

create trigger booking_event_log
after insert or update on public.bookings
for each row execute function public.record_booking_events();

create or replace function public.prevent_ledger_mutation()
returns trigger
language plpgsql
as $$
begin
  raise exception 'Ledger transactions are immutable. Record a refund or adjustment instead.';
end;
$$;

create trigger guest_payment_immutable
before update or delete on public.guest_payment_transactions
for each row execute function public.prevent_ledger_mutation();
create trigger commission_payment_immutable
before update or delete on public.commission_payment_transactions
for each row execute function public.prevent_ledger_mutation();
create trigger status_events_immutable
before update or delete on public.booking_status_events
for each row execute function public.prevent_ledger_mutation();
create trigger audit_events_immutable
before update or delete on public.audit_events
for each row execute function public.prevent_ledger_mutation();

create or replace view public.booking_financials
with (security_invoker = true)
as
select
  b.id,
  b.reference,
  b.total_amount,
  coalesce(sum(
    case p.direction
      when 'payment' then p.amount
      when 'refund' then -p.amount
      else p.amount
    end
  ), 0)::numeric(12,2) as collected_amount,
  (b.total_amount - coalesce(sum(
    case p.direction
      when 'payment' then p.amount
      when 'refund' then -p.amount
      else p.amount
    end
  ), 0))::numeric(12,2) as guest_balance
from public.bookings b
left join public.guest_payment_transactions p on p.booking_id = b.id
group by b.id;

create or replace view public.agent_rollups
with (security_invoker = true)
as
select
  a.id,
  a.name,
  a.phone,
  a.email,
  a.notes,
  a.is_active,
  count(distinct b.id) filter (where b.status <> 'cancelled') as bookings_count,
  coalesce(sum(b.commission_fixed) filter (where b.status <> 'cancelled'), 0)::numeric(12,2) as earned,
  coalesce((
    select sum(cp.amount)
    from public.commission_payment_transactions cp
    join public.bookings cb on cb.id = cp.booking_id
    where cp.agent_id = a.id and cb.status <> 'cancelled'
  ), 0)::numeric(12,2) as paid,
  (
    coalesce(sum(b.commission_fixed) filter (where b.status <> 'cancelled'), 0)
    - coalesce((
      select sum(cp.amount)
      from public.commission_payment_transactions cp
      join public.bookings cb on cb.id = cp.booking_id
      where cp.agent_id = a.id and cb.status <> 'cancelled'
    ), 0)
  )::numeric(12,2) as outstanding
from public.agents a
left join public.bookings b on b.agent_id = a.id
group by a.id;

create or replace view public.owner_monthly_summary
with (security_invoker = true)
as
select
  date_trunc('month', b.checkin_date)::date as month,
  count(*) filter (where b.status in ('confirmed', 'checked_in', 'checked_out')) as booking_count,
  coalesce(sum(b.total_amount) filter (where b.status in ('confirmed', 'checked_in', 'checked_out')), 0)::numeric(14,2) as gross_booking_value,
  coalesce(sum(b.total_amount) filter (where b.status = 'blocked'), 0)::numeric(14,2) as blocked_potential_value,
  coalesce(sum(b.commission_fixed) filter (where b.status in ('confirmed', 'checked_in', 'checked_out')), 0)::numeric(14,2) as commission_fixed,
  coalesce(sum(b.total_amount - b.commission_fixed) filter (where b.status in ('confirmed', 'checked_in', 'checked_out')), 0)::numeric(14,2) as net_booking_income
from public.bookings b
group by date_trunc('month', b.checkin_date);

create or replace function public.public_availability(
  raw_token text,
  from_date date default current_date,
  to_date date default current_date + 90
)
returns table (
  availability_date date,
  unit_code text,
  availability text,
  day_type text
)
language sql
security definer
set search_path = public
as $$
  with valid_token as (
    select id
    from public.public_share_tokens
    where token_hash = encode(extensions.digest(convert_to(raw_token, 'UTF8'), 'sha256'), 'hex')
      and is_active = true
      and (expires_at is null or expires_at > now())
  ),
  days as (
    select generate_series(
      greatest(from_date, current_date),
      least(to_date, from_date + 180),
      interval '1 day'
    )::date as stay_date
    where exists(select 1 from valid_token)
  ),
  daily_type as (
    select
      d.stay_date,
      case
        when bool_or(b.category = 'bachelors') and bool_or(b.category <> 'bachelors') then 'Mixed'
        when bool_or(b.category = 'bachelors') then 'Bachelors'
        when bool_or(b.category <> 'bachelors') then 'Family'
        else null
      end as day_type
    from days d
    left join public.bookings b
      on d.stay_date >= b.checkin_date and d.stay_date < b.checkout_date
      and b.status in ('confirmed', 'checked_in')
    group by d.stay_date
  )
  select
    d.stay_date,
    u.code,
    case
      when exists (
        select 1 from public.booking_units bu
        where bu.unit_id = u.id
          and d.stay_date >= bu.checkin_date and d.stay_date < bu.checkout_date
          and bu.status in ('confirmed', 'checked_in')
      ) then 'Sold'
      when exists (
        select 1 from public.booking_units bu
        where bu.unit_id = u.id
          and d.stay_date >= bu.checkin_date and d.stay_date < bu.checkout_date
          and bu.status = 'blocked'
      ) then 'Blocked'
      else 'Available'
    end,
    dt.day_type
  from days d
  cross join public.units u
  join daily_type dt on dt.stay_date = d.stay_date
  where u.is_active = true
  order by d.stay_date, u.sort_order;
$$;

revoke all on function public.public_availability(text, date, date) from public;
grant execute on function public.public_availability(text, date, date) to anon, authenticated;

create or replace function public.expire_blocked_bookings()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  affected integer;
begin
  update public.bookings
  set status = 'cancelled',
      cancellation_reason = 'Block expired automatically',
      updated_at = now()
  where status = 'blocked' and block_expires_at <= now();
  get diagnostics affected = row_count;
  return affected;
end;
$$;

insert into public.units (code, unit_type, bedrooms, capacity, weekday_rate, weekend_rate, sort_order)
values
  ('1BH-1', '1BH', 1, 5, 4500, 6000, 1),
  ('1BH-2', '1BH', 1, 5, 4500, 6000, 2),
  ('1BH-3', '1BH', 1, 5, 4500, 6000, 3),
  ('2BH-1', '2BH', 2, 10, 7500, 10000, 4),
  ('2BH-2', '2BH', 2, 10, 7500, 10000, 5);

insert into public.resort_settings (confirmation_terms)
values ('[
  "Valid photo ID proof is required for all adults at check-in. PAN card is not accepted.",
  "Full balance payment must be settled before check-in.",
  "Sound restrictions inside the premises start from 10:00 PM (Vythiri Police order).",
  "The swimming pool is open until 10:30 PM.",
  "Guests are responsible for any loss or damage to resort property.",
  "No cancellation policy applies during peak season.",
  "Foreign nationals must carry a passport and valid visa."
]'::jsonb);

insert into public.amenities (name, group_name, is_extra_charge, charge_amount, sort_order)
values
  ('Carrom', 'Indoor', false, null, 1),
  ('TV', 'Indoor', false, null, 2),
  ('WiFi', 'Indoor', false, null, 3),
  ('Music System', 'Indoor', false, null, 4),
  ('Kitchen', 'Indoor', true, 500, 5),
  ('Swimming Pool', 'Outdoor', false, null, 6),
  ('Kids Pool', 'Outdoor', false, null, 7),
  ('Kids Play Area', 'Outdoor', false, null, 8),
  ('Outdoor Games', 'Outdoor', false, null, 9),
  ('Parking', 'General', false, null, 10),
  ('Hot Water', 'General', false, null, 11),
  ('Power Backup', 'General', false, null, 12),
  ('CCTV', 'General', false, null, 13),
  ('Driver Room', 'General', false, null, 14),
  ('Food Delivery', 'General', false, null, 15),
  ('Campfire', 'Evening', true, 500, 16),
  ('BBQ', 'Evening', true, 500, 17);

alter table public.approved_users enable row level security;
alter table public.profiles enable row level security;
alter table public.units enable row level security;
alter table public.resort_settings enable row level security;
alter table public.amenities enable row level security;
alter table public.agents enable row level security;
alter table public.bookings enable row level security;
alter table public.booking_units enable row level security;
alter table public.guest_payment_transactions enable row level security;
alter table public.commission_payment_transactions enable row level security;
alter table public.booking_status_events enable row level security;
alter table public.audit_events enable row level security;
alter table public.confirmation_versions enable row level security;
alter table public.public_share_tokens enable row level security;
alter table public.scheduled_job_runs enable row level security;
alter table public.operational_alerts enable row level security;

create policy profiles_self_or_admin_select on public.profiles
for select to authenticated
using (id = auth.uid() or public.current_profile_role() = 'owner_admin');
create policy profiles_admin_update on public.profiles
for update to authenticated
using (public.current_profile_role() = 'owner_admin')
with check (public.current_profile_role() = 'owner_admin');

create policy approved_users_admin_all on public.approved_users
for all to authenticated
using (public.current_profile_role() = 'owner_admin')
with check (public.current_profile_role() = 'owner_admin');

create policy units_active_read on public.units
for select to authenticated using (public.is_active_user());
create policy units_admin_write on public.units
for all to authenticated
using (public.current_profile_role() = 'owner_admin')
with check (public.current_profile_role() = 'owner_admin');

create policy settings_active_read on public.resort_settings
for select to authenticated using (public.is_active_user());
create policy settings_admin_write on public.resort_settings
for all to authenticated
using (public.current_profile_role() = 'owner_admin')
with check (public.current_profile_role() = 'owner_admin');

create policy amenities_active_read on public.amenities
for select to authenticated using (public.is_active_user());
create policy amenities_admin_write on public.amenities
for all to authenticated
using (public.current_profile_role() = 'owner_admin')
with check (public.current_profile_role() = 'owner_admin');

create policy agents_active_read on public.agents
for select to authenticated using (public.is_active_user());
create policy agents_staff_write on public.agents
for all to authenticated
using (public.current_profile_role() in ('owner_admin', 'booking_staff'))
with check (public.current_profile_role() in ('owner_admin', 'booking_staff'));

create policy bookings_active_read on public.bookings
for select to authenticated using (public.is_active_user());
create policy bookings_staff_insert on public.bookings
for insert to authenticated
with check (
  public.current_profile_role() in ('owner_admin', 'booking_staff')
  and created_by = auth.uid()
  and updated_by = auth.uid()
);
create policy bookings_staff_update on public.bookings
for update to authenticated
using (public.current_profile_role() in ('owner_admin', 'booking_staff'))
with check (
  public.current_profile_role() in ('owner_admin', 'booking_staff')
  and updated_by = auth.uid()
);

create policy booking_units_active_read on public.booking_units
for select to authenticated
using (public.is_active_user());
create policy booking_units_staff_write on public.booking_units
for all to authenticated
using (public.current_profile_role() in ('owner_admin', 'booking_staff'))
with check (public.current_profile_role() in ('owner_admin', 'booking_staff'));

create policy guest_payments_active_read on public.guest_payment_transactions
for select to authenticated using (public.is_active_user());
create policy guest_payments_staff_insert on public.guest_payment_transactions
for insert to authenticated
with check (
  public.current_profile_role() in ('owner_admin', 'booking_staff')
  and recorded_by = auth.uid()
);

create policy commission_payments_active_read on public.commission_payment_transactions
for select to authenticated using (public.is_active_user());
create policy commission_payments_staff_insert on public.commission_payment_transactions
for insert to authenticated
with check (
  public.current_profile_role() in ('owner_admin', 'booking_staff')
  and recorded_by = auth.uid()
);

create policy status_events_active_read on public.booking_status_events
for select to authenticated using (public.is_active_user());

create policy audit_events_admin_read on public.audit_events
for select to authenticated using (public.current_profile_role() = 'owner_admin');

create policy confirmation_versions_active_read on public.confirmation_versions
for select to authenticated using (public.is_active_user());
create policy confirmation_versions_staff_insert on public.confirmation_versions
for insert to authenticated
with check (
  public.current_profile_role() in ('owner_admin', 'booking_staff')
  and generated_by = auth.uid()
);
create policy confirmation_versions_staff_update on public.confirmation_versions
for update to authenticated
using (public.current_profile_role() in ('owner_admin', 'booking_staff'))
with check (public.current_profile_role() in ('owner_admin', 'booking_staff'));

create policy share_tokens_admin_all on public.public_share_tokens
for all to authenticated
using (public.current_profile_role() = 'owner_admin')
with check (public.current_profile_role() = 'owner_admin');

create policy job_runs_admin_read on public.scheduled_job_runs
for select to authenticated using (public.current_profile_role() = 'owner_admin');
create policy alerts_active_read on public.operational_alerts
for select to authenticated using (public.is_active_user());
create policy alerts_admin_update on public.operational_alerts
for update to authenticated
using (public.current_profile_role() = 'owner_admin')
with check (public.current_profile_role() = 'owner_admin');

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('confirmations', 'confirmations', false, 10485760, array['application/pdf'])
on conflict (id) do nothing;

create policy confirmations_authenticated_read on storage.objects
for select to authenticated
using (
  bucket_id = 'confirmations'
  and public.is_active_user()
);
create policy confirmations_staff_insert on storage.objects
for insert to authenticated
with check (
  bucket_id = 'confirmations'
  and public.current_profile_role() in ('owner_admin', 'booking_staff')
);
