import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { formatDate } from "@/lib/domain";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Samara availability", robots: { index: false, follow: false } };

type Row = { availability_date: string; unit_code: string; availability: "Available" | "Sold" | "Blocked"; day_type: string | null };

export default async function PublicAvailabilityPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ from?: string; to?: string }>;
}) {
  const { token } = await params;
  const query = await searchParams;
  const today = new Date().toISOString().slice(0, 10);
  const future = new Date();
  future.setDate(future.getDate() + 60);
  const from = /^\d{4}-\d{2}-\d{2}$/.test(query.from ?? "") ? query.from! : today;
  const to = /^\d{4}-\d{2}-\d{2}$/.test(query.to ?? "") ? query.to! : future.toISOString().slice(0, 10);
  const admin = getAdminSupabase();
  if (!admin) throw new Error("Availability service is not configured.");
  const { data, error } = await admin.rpc("public_availability", { raw_token: token, from_date: from, to_date: to });
  if (error || !data?.length) notFound();
  const rows = data as Row[];
  const dates = [...new Set(rows.map((row) => row.availability_date))];
  const units = [...new Set(rows.map((row) => row.unit_code))];
  const byKey = new Map(rows.map((row) => [`${row.availability_date}:${row.unit_code}`, row]));

  return (
    <main className="public-page">
      <header className="public-header">
        <img src="/brand/svg/color-variants/logo-wordmark-white.svg" alt="Samara Resort" />
        <div><strong>Live availability</strong><span>Samara Resort · Vythiri, Wayanad</span></div>
      </header>
      <section className="public-content">
        <div className="page-heading">
          <div><p className="eyebrow">Read-only calendar</p><h1>Plan a Samara stay</h1><p className="muted">Availability is shown by night. Check-out dates do not occupy a unit.</p></div>
          <form className="public-date-form"><label>From<input name="from" type="date" defaultValue={from} min={today} /></label><label>To<input name="to" type="date" defaultValue={to} min={from} /></label><button className="button button-primary">Update dates</button></form>
        </div>
        <div className="calendar-legend"><span><i className="legend-dot available" />Available</span><span><i className="legend-dot sold" />Sold</span><span><i className="legend-dot blocked" />Blocked</span></div>
        <div className="public-availability-grid">
          {dates.map((date) => {
            const dayRows = units.map((unit) => byKey.get(`${date}:${unit}`)!);
            return <article className="availability-day" key={date}>
              <div><strong>{formatDate(date)}</strong><span>{dayRows[0]?.day_type || "Open day"}</span></div>
              <div className="availability-units">{dayRows.map((row) => <span className={`availability-pill ${row.availability.toLowerCase()}`} key={row.unit_code}><b>{row.unit_code}</b>{row.availability}</span>)}</div>
            </article>;
          })}
        </div>
        <footer className="public-trust"><ShieldCheck size={18} /><span>This privacy-safe view contains no guest, contact, or payment details.</span></footer>
      </section>
    </main>
  );
}
