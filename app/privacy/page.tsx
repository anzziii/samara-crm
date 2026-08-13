import type { Metadata } from "next";
import Link from "next/link";
import { ShieldCheck } from "lucide-react";

export const metadata: Metadata = {
  title: "Privacy policy",
  description: "How Samara Resort handles guest and staff information in Samara CRM.",
};

export default function PrivacyPolicyPage() {
  return (
    <main className="privacy-page">
      <article className="privacy-document">
        <header>
          <div className="privacy-mark"><ShieldCheck size={24} /></div>
          <p className="eyebrow">Samara Resort · Vythiri</p>
          <h1>Privacy policy</h1>
          <p className="privacy-updated">Effective 13 August 2026</p>
          <p>
            This policy explains how Samara Resort uses personal information in the Samara CRM
            booking and property-operations system, including its WhatsApp guest messaging.
          </p>
        </header>

        <section>
          <h2>Information we use</h2>
          <p>
            We process information needed to manage a stay: guest name, phone number, city,
            booking dates, guest counts, selected accommodation, booking source, payments,
            discounts, refunds, agent information, and operational notes. For authorized staff,
            we also process account identifiers, access roles, notification subscriptions, and
            security or audit records.
          </p>
        </section>

        <section>
          <h2>Why we use it</h2>
          <p>
            We use this information to create and manage bookings, prevent conflicting stays,
            issue confirmation documents, send requested WhatsApp confirmations and pre-arrival
            reminders, support check-in and check-out, record payments, produce owner reports,
            protect the service, and meet applicable operational or legal obligations.
          </p>
        </section>

        <section>
          <h2>Service providers</h2>
          <p>
            Information is handled only as needed by services that operate the CRM: Supabase for
            authentication, database and file storage; Vercel for application hosting; Meta and
            WhatsApp for guest messages and delivery status; Google for staff sign-in and map
            directions; and GitHub for software deployment. We do not sell guest information.
          </p>
        </section>

        <section>
          <h2>Retention and security</h2>
          <p>
            Access is limited to approved Samara staff according to their role. We use encrypted
            connections, access controls, audit records, and managed infrastructure. Booking and
            financial records are retained only for resort operations and applicable legal or
            accounting requirements, then removed or anonymized when no longer required.
          </p>
        </section>

        <section id="requests">
          <h2>Your choices and requests</h2>
          <p>
            Guests may ask to access, correct, or delete their personal information, subject to
            records Samara must retain. Contact Samara Resort through the official phone or
            WhatsApp number shown on your booking confirmation and include your booking reference.
            Guests can also ask staff to stop non-essential WhatsApp communication.
          </p>
        </section>

        <section>
          <h2>Updates</h2>
          <p>
            We may update this policy when the CRM or legal requirements change. The effective date
            above identifies the current version.
          </p>
        </section>

        <footer>
          <Link href="/">Return to Samara CRM</Link>
        </footer>
      </article>
    </main>
  );
}
