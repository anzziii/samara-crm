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
- `WHATSAPP_PREARRIVAL_TEMPLATE`

Never commit `.env.local`.

## WhatsApp automation

The direct Meta Cloud API integration sends two utility messages for new confirmed
bookings:

1. `samara_booking_confirmation` immediately after save. Configure an approved
   Utility template with a **Document** header and three body variables in this
   order: guest name, booking reference, and check-in date.
2. `samara_pre_arrival_reminder` on the evening before arrival. Configure an
   approved Utility template with six body variables in this order: guest name,
   booking reference, check-in date, balance due, Google Maps URL, and caretaker
   phone.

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
