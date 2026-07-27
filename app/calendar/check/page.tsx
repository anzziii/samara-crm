import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { requireProfile } from "@/lib/auth";
import { formatDate, toISODate } from "@/lib/domain";

export const dynamic = "force-dynamic";

export default async function QuickAvailabilityPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { supabase, profile } = await requireProfile();
  const params = await searchParams;
  const today = toISODate(new Date());
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const defaultCheckout = toISODate(tomorrow);
  const checkin = typeof params.checkin === "string" ? params.checkin : today;
  const checkout = typeof params.checkout === "string" ? params.checkout : defaultCheckout;

  const [unitsResult, occupiedResult] = await Promise.all([
    supabase.from("units").select("id, code, unit_type, capacity").eq("is_active", true).order("sort_order"),
    supabase
      .from("booking_units")
      .select("unit_id, status, booking_id, bookings(reference, guest_name)")
      .lt("checkin_date", checkout)
      .gt("checkout_date", checkin)
      .in("status", ["confirmed", "blocked", "checked_in"]),
  ]);
  const occupied = new Map((occupiedResult.data ?? []).map((item) => [item.unit_id, item]));

  return (
    <AppShell profile={profile}>
      <div className="page-heading"><div><p className="eyebrow">Fast date check</p><h2>Quick availability</h2><p className="muted">{formatDate(checkin)} to {formatDate(checkout)}</p></div><Link href="/calendar" className="button button-secondary">Full calendar</Link></div>
      <form className="toolbar">
        <div className="field"><label htmlFor="quick-checkin">Check-in</label><input id="quick-checkin" type="date" name="checkin" defaultValue={checkin} /></div>
        <div className="field"><label htmlFor="quick-checkout">Check-out</label><input id="quick-checkout" type="date" name="checkout" defaultValue={checkout} /></div>
        <button className="button button-primary">Check dates</button>
      </form>
      <div className="card-grid">
        {(unitsResult.data ?? []).map((unit) => {
          const conflict = occupied.get(unit.id);
          return (
            <div className="content-card" key={unit.id}>
              <p className="card-label">{unit.unit_type} · {unit.capacity} guests</p>
              <h3>{unit.code}</h3>
              <div style={{ marginTop: 18 }}><span className={`status-badge ${conflict ? (conflict.status === "blocked" ? "status-blocked" : "status-cancelled") : "status-confirmed"}`}>{conflict ? (conflict.status === "blocked" ? "Blocked" : "Sold") : "Available"}</span></div>
              {!conflict && <Link href={`/bookings/new?checkin=${checkin}&checkout=${checkout}&unit=${unit.code}`} className="button button-secondary" style={{ marginTop: 16, width: "100%" }}>Book this unit</Link>}
            </div>
          );
        })}
      </div>
    </AppShell>
  );
}
