import Link from "next/link";
import { Download, Filter } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { requireProfile } from "@/lib/auth";
import { formatDate, formatINR, nightsBetween, paymentBalance } from "@/lib/domain";

export const dynamic = "force-dynamic";

type ReportSearch = { from?: string; to?: string };
type Payment = { booking_id: string; amount: number; direction: string };
type ReportBooking = {
  id: string; reference: string; guest_name: string; created_at: string; checkin_date: string;
  checkout_date: string; nights: number; total_amount: number; commission_fixed: number;
  category: string; source: string; status: string;
};

export default async function ReportsPage({ searchParams }: { searchParams: Promise<ReportSearch> }) {
  const params = await searchParams;
  const from = isoDate(params.from) ? params.from! : "";
  const to = isoDate(params.to) ? params.to! : "";
  const { supabase, profile } = await requireProfile(["owner_admin", "owner_viewer"]);
  const [bookingsResult, paymentsResult, commissionResult, unitsResult] = await Promise.all([
    supabase.from("bookings").select("id, reference, guest_name, created_at, checkin_date, checkout_date, nights, total_amount, commission_fixed, category, source, status").order("checkin_date"),
    supabase.from("guest_payment_transactions").select("booking_id, amount, direction"),
    supabase.from("commission_payment_transactions").select("booking_id, amount"),
    supabase.from("units").select("id").eq("is_active", true),
  ]);
  const all = (bookingsResult.data ?? []) as ReportBooking[];
  const period = all.filter((booking) => (!from || booking.checkin_date >= from) && (!to || booking.checkin_date <= to));
  const eligible = period.filter((booking) => ["confirmed", "checked_in", "checked_out"].includes(booking.status));
  const cancelled = period.filter((booking) => booking.status === "cancelled");
  const blocked = period.filter((booking) => booking.status === "blocked");
  const paymentMap = new Map<string, Payment[]>();
  for (const row of (paymentsResult.data ?? []) as Payment[]) {
    const entries = paymentMap.get(row.booking_id) ?? [];
    entries.push({ ...row, amount: Number(row.amount) });
    paymentMap.set(row.booking_id, entries);
  }
  const commissionPaidMap = new Map<string, number>();
  for (const row of commissionResult.data ?? []) {
    commissionPaidMap.set(row.booking_id, (commissionPaidMap.get(row.booking_id) ?? 0) + Number(row.amount));
  }
  const rows = eligible.map((booking) => ({
    booking,
    money: paymentBalance(Number(booking.total_amount), paymentMap.get(booking.id) ?? []),
  }));
  const sums = rows.reduce((s, row) => ({
    payable: s.payable + row.money.payable,
    collected: s.collected + row.money.collected,
    balance: s.balance + row.money.balance,
    refunds: s.refunds + row.money.refunded,
    discounts: s.discounts + row.money.discounted,
  }), { payable: 0, collected: 0, balance: 0, refunds: 0, discounts: 0 });
  const commissionFixed = eligible.reduce((sum, b) => sum + Number(b.commission_fixed), 0);
  const commissionPaid = eligible.reduce((sum, b) => sum + (commissionPaidMap.get(b.id) ?? 0), 0);
  const occupiedNights = eligible.reduce((sum, b) => sum + Math.max(1, Number(b.nights) || nightsBetween(b.checkin_date, b.checkout_date)), 0);
  const derivedFrom = from || eligible.at(0)?.checkin_date || "";
  const derivedTo = to || eligible.at(-1)?.checkout_date || "";
  const calendarDays = derivedFrom && derivedTo ? Math.max(1, nightsBetween(derivedFrom, derivedTo) + 1) : 0;
  const capacityNights = (unitsResult.data?.length ?? 0) * calendarDays;
  const occupancy = capacityNights ? Math.min(100, (occupiedNights / capacityNights) * 100) : 0;
  const leadDays = eligible.length ? eligible.reduce((sum, b) => sum + Math.max(0, nightsBetween(b.created_at.slice(0, 10), b.checkin_date)), 0) / eligible.length : 0;
  const byMonth = new Map<string, { gross: number; net: number; count: number; commission: number }>();
  for (const row of rows) {
    const month = row.booking.checkin_date.slice(0, 7);
    const current = byMonth.get(month) ?? { gross: 0, net: 0, count: 0, commission: 0 };
    current.gross += row.money.payable;
    current.commission += Number(row.booking.commission_fixed);
    current.net += row.money.payable - Number(row.booking.commission_fixed);
    current.count += 1;
    byMonth.set(month, current);
  }
  const trend = [...byMonth.entries()].sort(([a], [b]) => a.localeCompare(b));
  const maxNet = Math.max(1, ...trend.map(([, value]) => Math.max(0, value.net)));
  const sourceRollup = rollup(rows, (row) => row.booking.source);
  const categoryRollup = rollup(rows, (row) => row.booking.category);

  return (
    <AppShell profile={profile}>
      <div className="page-heading">
        <div><p className="eyebrow">Operational and income insight</p><h2>Owner reports</h2><p className="muted">Adjusted values include recorded refunds and discounts.</p></div>
        <a className="button button-secondary" href="/api/exports/bookings"><Download size={17} /> CSV</a>
      </div>
      <form className="panel report-filter" method="get">
        <div className="report-filter-fields">
          <label>From<input type="date" name="from" defaultValue={from} /></label>
          <label>To<input type="date" name="to" defaultValue={to} /></label>
          <button className="button button-primary" type="submit"><Filter size={16} /> Apply period</button>
          <Link
            className={`button button-secondary report-all-button${!from && !to ? " is-active" : ""}`}
            href="/reports"
            aria-current={!from && !to ? "page" : undefined}
          >
            All
          </Link>
        </div>
        <span className="report-filter-summary">{from || to ? `${from ? formatDate(from) : "Beginning"} – ${to ? formatDate(to) : "Today"}` : "Showing all booking dates"}</span>
      </form>

      <section className="money-hero report-hero">
        <div><p className="eyebrow eyebrow-light">Net booking income</p><strong>{formatINR(sums.payable - commissionFixed)}</strong><span>Adjusted booking value less fixed agent commission. This is not accounting profit.</span></div>
        <div className="money-hero-grid">
          <div><span>Adjusted booking value</span><b>{formatINR(sums.payable)}</b></div>
          <div><span>Net collected</span><b>{formatINR(sums.collected)}</b></div>
          <div><span>Guest balance</span><b>{formatINR(sums.balance)}</b></div>
          <div><span>Blocked potential</span><b>{formatINR(blocked.reduce((sum, b) => sum + Number(b.total_amount), 0))}</b></div>
        </div>
      </section>

      <section className="metric-grid report-metrics">
        <ReportMetric label="Occupancy" value={`${occupancy.toFixed(1)}%`} detail={`${occupiedNights} unit nights`} />
        <ReportMetric label="Average daily rate" value={formatINR(occupiedNights ? sums.payable / occupiedNights : 0)} />
        <ReportMetric label="Average stay" value={`${eligible.length ? (occupiedNights / eligible.length).toFixed(1) : "0"} nights`} />
        <ReportMetric label="Booking lead time" value={`${leadDays.toFixed(1)} days`} />
        <ReportMetric label="Refunds" value={formatINR(sums.refunds)} />
        <ReportMetric label="Discounts" value={formatINR(sums.discounts)} />
        <ReportMetric label="Commission outstanding" value={formatINR(Math.max(0, commissionFixed - commissionPaid))} />
        <ReportMetric label="Cancellation rate" value={`${period.length ? ((cancelled.length / period.length) * 100).toFixed(1) : "0"}%`} />
      </section>

      <div className="dashboard-grid">
        <section className="panel">
          <div className="panel-heading"><div><p className="eyebrow">Check-in month</p><h3>Net income trend</h3></div></div>
          <div className="bar-chart">{trend.length ? trend.map(([month, value]) => (
            <div className="bar-column" key={month}><span className="bar-value">{formatINR(value.net)}</span><div className="bar-track"><div className="bar-fill" style={{ height: `${Math.max(5, (Math.max(0, value.net) / maxNet) * 100)}%` }} /></div><strong>{monthLabel(month)}</strong></div>
          )) : <p className="muted">No bookings in this period.</p>}</div>
        </section>
        <section className="panel">
          <div className="panel-heading"><div><p className="eyebrow">Mix</p><h3>Income composition</h3></div></div>
          <div className="rollup-list"><Rollup title="By source" values={sourceRollup} /><Rollup title="By category" values={categoryRollup} /></div>
        </section>
      </div>

      <section className="panel report-drilldown">
        <div className="panel-heading"><div><p className="eyebrow">Drill-down</p><h3>Bookings in this report</h3></div><span>{rows.length} bookings</span></div>
        <div className="data-table-wrap"><table className="data-table mobile-card-table"><thead><tr><th>Booking</th><th>Check-in</th><th>Source</th><th>Payable</th><th>Collected</th><th>Balance</th></tr></thead><tbody>
          {rows.map(({ booking, money }) => <tr key={booking.id}><td data-label="Booking"><Link href={`/bookings/${booking.id}`}><strong>{booking.reference}</strong><br/><small>{booking.guest_name}</small></Link></td><td data-label="Check-in">{formatDate(booking.checkin_date)}</td><td data-label="Source">{booking.source.replaceAll("_", " ")}</td><td data-label="Payable">{formatINR(money.payable)}</td><td data-label="Collected">{formatINR(money.collected)}</td><td data-label="Balance"><strong>{formatINR(money.balance)}</strong></td></tr>)}
        </tbody></table></div>
      </section>
    </AppShell>
  );
}

function ReportMetric({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return <div className="metric-card"><span>{label}</span><strong className="metric-compact">{value}</strong>{detail && <small>{detail}</small>}</div>;
}
function rollup(items: Array<{ booking: ReportBooking; money: { payable: number } }>, key: (item: { booking: ReportBooking; money: { payable: number } }) => string) {
  const result = new Map<string, { count: number; value: number }>();
  for (const item of items) { const name = key(item); const current = result.get(name) ?? { count: 0, value: 0 }; current.count++; current.value += item.money.payable; result.set(name, current); }
  return [...result.entries()].sort(([, a], [, b]) => b.value - a.value);
}
function Rollup({ title, values }: { title: string; values: Array<[string, { count: number; value: number }]> }) {
  return <div><p className="card-label">{title}</p>{values.map(([label, item]) => <div className="rollup-row" key={label}><span>{label.replaceAll("_", " ")} <small>({item.count})</small></span><b>{formatINR(item.value)}</b></div>)}</div>;
}
function isoDate(value?: string) { return Boolean(value && /^\d{4}-\d{2}-\d{2}$/.test(value)); }
function monthLabel(month: string) {
  return new Intl.DateTimeFormat("en", { month: "long", timeZone: "UTC" }).format(new Date(`${month}-01T00:00:00Z`));
}
