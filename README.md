# Samara CRM / SBS 2.0

Production booking and resort-operations system for Samara Resort, Vythiri.

## Product scope

- Invite-only Google authentication with Owner/Admin, Booking Staff, and Owner Viewer roles
- Five-unit availability calendar with race-safe, checkout-exclusive overlap protection
- Confirmed bookings, expiring 24-hour/3-day blocks, check-in/out, cancellation, and restoration
- Direct and agent bookings with immutable guest and commission transaction ledgers
- Forward/reverse room, guest, and custom pricing
- Guest-type mixing warnings with recorded staff overrides
- Official, versioned PDF confirmations in private object storage
- Agent statements, owner reporting, CSV exports, and immutable audit history
- Tokenized public availability that never exposes guest, contact, or financial details
- Installable PWA shell with explicit offline state

## Architecture

- App: Next.js 16 / React 19, compiled with vinext for Sites compatibility
- Database/Auth/Storage: dedicated Supabase project in `ap-south-1`
- Primary production hosting: Vercel
- Secondary release artifact: OpenAI Sites
- Scheduled automation: database-native hourly Supabase Cron job for block expiry
- Timezone: `Asia/Kolkata`; currency: INR

The database is created solely from versioned SQL migrations under `supabase/migrations/`. No legacy Google Sheet data is imported.

## Local setup

Use Node 22.13 or newer.

```bash
npm ci
cp .env.example .env.local
npm run dev
```

Required environment variables:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
- `SUPABASE_SECRET_KEY`
- `CRON_SECRET`
- `NEXT_PUBLIC_APP_URL`
- `GOOGLE_MAPS_URL`
- `WHATSAPP_AUTOMATION_ENABLED`
- `WHATSAPP_GRAPH_VERSION`
- `WHATSAPP_PHONE_NUMBER_ID`
- `WHATSAPP_ACCESS_TOKEN`
- `WHATSAPP_APP_SECRET`
- `WHATSAPP_VERIFY_TOKEN`
- `WHATSAPP_TEMPLATE_LANGUAGE`
- `WHATSAPP_CONFIRMATION_TEMPLATE`
- `WHATSAPP_LATE_CONFIRMATION_TEMPLATE`
- `WHATSAPP_PREARRIVAL_TEMPLATE`

Never commit `.env.local`.

## Routine booking automation

Settings → Property operations → Booking automation offers independent owner-only
switches for scheduled check-in/out and automatic guest-balance recording. Both
start disabled. A database Cron job runs every five minutes, even when the app is
closed, using the property's configured timezone and check-in/out times.

Enabling applies to current/upcoming stays whose scheduled checkout is at or after
activation. Completed past stays, cancelled bookings and temporary blocks are
excluded. Automatic payment recording assumes the remaining balance was received
at check-in; it does not verify a bank transaction or move funds. The receipt uses
payment mode `other` and an explicit automation note. Advances, refunds, discounts
and reversals are included in the balance calculation; the automatic receipt is
written once per booking. Refunds, discounts and agent commission records remain
manual. Disabling restores manual controls without removing history.

Integration verification on an isolated local PostgreSQL 17 instance:
`node scripts/test-booking-automation.mjs` (Windows; set `SAMARA_POSTGRES_BIN` if
PostgreSQL is installed elsewhere). This never connects to the production database.

## WhatsApp automation

The direct Meta Cloud API integration uses three approved Utility templates:

1. `samara_booking_confirmation_v2` sends immediately after save when the booking
   is made at least two calendar days before arrival. It has a **Document** header,
   three body variables (guest name, booking reference, check-in date), directions,
   and a Call Samara action.
2. `samara_booking_confirmation_v3` sends instead for previous-day and same-day
   bookings. It uses the same header and variables, but routes check-in support to
   the caretaker because those bookings do not receive a separate reminder.
3. `samara_pre_arrival_reminder_v2` sends on the evening before arrival only when
   the booking was created at least two calendar days earlier. It has four body
   variables (guest name, booking reference, check-in date, balance due), plus
   directions and caretaker actions.

The caretaker actions point to `/api/public/caretaker-whatsapp`, which resolves the
current caretaker number from CRM Settings at click time. The retired unsuffixed
templates are not used by the application.

Set the webhook callback to `/api/whatsapp/webhook`, subscribe it to WhatsApp
message events, and use the same secret value stored as
`WHATSAPP_VERIFY_TOKEN`. Keep `WHATSAPP_AUTOMATION_ENABLED=false` until the
production phone number, payment method, templates, permanent system-user token,
and webhook are ready.

Owner/Admin users can set a monthly warning threshold and a hard pause threshold
under Settings. The server reserves a conservative INR estimate before each
outgoing message and leaves messages queued once the pause threshold would be
exceeded. The counter resets automatically each calendar month.

## Validation

```bash
npm run test:all
npx supabase db lint --linked --level warning
npm audit --omit=dev
```

The test suite covers overlap boundaries, night derivation, guest-type mixing, unit summaries, forward/reverse pricing, payment/refund arithmetic, commission state, and booking-reference formatting. Database constraints and RLS policies are migration-defined and linted against the linked production project.

## Deployment and recovery

1. Apply migrations with `npx supabase db push`.
2. Configure the environment variables in the hosting provider.
3. Set the Supabase Auth Site URL and allowed callback URLs to the production origin plus `/auth/callback`.
4. Deploy the immutable application commit.
5. Verify Google sign-in, each role, one booking flow, PDF generation, public availability, and the recorded Supabase Cron run.

Recovery is performed from the dedicated Supabase project’s managed backups or point-in-time recovery when enabled on the project plan. Before any destructive schema operation:

1. Confirm the target project ref is `sksiexduklngweymnrfc`.
2. Take or verify a fresh managed backup.
3. Export the current schema migrations and critical tables.
4. Test restore into a separate recovery project; never overwrite an unrelated project.
5. Reconcile private `confirmations` storage objects against `confirmation_versions`.

Application releases are immutable and can be rolled back independently of the database. Booking references and transaction ledgers are intentionally never reset or rewritten.
