import { Download } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { requireProfile } from "@/lib/auth";
import { formatINR, paymentBalance } from "@/lib/domain";

export const dynamic = "force-dynamic";

export default async function ReportsPage() {
  const { supabase, profile } = await requireProfile(["owner_admin", "owner_viewer"]);
  const [bookingsResult, paymentsResult, commissionPaymentsResult] = await Promise.all([
    supabase.from("bookings").select("id, checkin_date, total_amount, commission_fixed, category, source, status, agent_id, agents(name), booking_units(units(code, unit_type))"),
    supabase.from("guest_payment_transactions").select("booking_id, amount, direction"),
    supabase.from("commission_payment_transactions").select("booking_id, amount"),
  ]);
  const bookings = bookingsResult.data ?? [];
  const eligible = bookings.filter((booking) => ["confirmed", "checked_in", "checked_out"].includes(booking.status));
  const blocked = bookings.filter((booking) => booking.status === "blocked");
  const paymentByBooking = new Map<string, Array<{ amount: number; direction: string }>>();
  (paymentsResult.data ?? []).forEach((payment) => {
    const transactions = paymentByBooking.get(payment.booking_id) ?? [];
    transactions.push({ amount: Number(payment.amount), direction: payment.direction });
    paymentByBooking.set(payment.booking_id, transactions);
  });
  const financials = eligible.reduce(
    (summary, booking) => {
      const bookingFinancials = paymentBalance(Number(booking.total_amount), paymentByBooking.get(booking.id) ?? []);
      summary.collected += bookingFinancials.collected;
      summary.balance += bookingFinancials.balance;
      summary.payable += bookingFinancials.payable;
      return summary;
    },
    { collected: 0, balance: 0, payable: 0 },
  );
  const commissionFixed = eligible.reduce((sum, booking) => sum + Number(booking.commission_fixed), 0);
  const commissionPaid = (commissionPaymentsResult.data ?? []).reduce((sum, payment) => sum + Number(payment.amount), 0);
  const byMonth = new Map<string, { gross: number; net: number; count: number }>();
  eligible.forEach((booking) => {
    const month = booking.checkin_date.slice(0, 7);
    const current = byMonth.get(month) ?? { gross: 0, net: 0, count: 0 };
    const bookingFinancials = paymentBalance(Number(booking.total_amount), paymentByBooking.get(booking.id) ?? []);
    current.gross += bookingFinancials.payable;
    current.net += bookingFinancials.payable - Number(booking.commission_fixed);
    current.count += 1;
    byMonth.set(month, current);
  });
  const trend = [...byMonth.entries()].sort(([a], [b]) => a.localeCompare(b)).slice(-12);
  const maxNet = Math.max(1, ...trend.map(([, value]) => value.net));
  const categoryRollup = rollup(eligible, (booking) => booking.category);
  const sourceRollup = rollup(eligible, (booking) => booking.source);
  const statusRollup = rollup(bookings.filter((booking) => booking.status !== "cancelled"), (booking) => booking.status);

  return (
    <AppShell profile={profile}>
      <div className="page-heading">
        <div><p className="eyebrow">Money-first reporting</p><h2>Owner reports</h2><p className="muted">Bookings grouped by check-in month. Cancelled bookings are excluded.</p></div>
        <div style={{ display: "flex", gap: 8 }}><a className="button button-secondary" href="/api/exports/bookings"><Download size={17} /> CSV</a></div>
      </div>

      <section className="money-hero report-hero">
        <div><p className="eyebrow eyebrow-light">Net booking income</p><strong>{formatINR(financials.payable - commissionFixed)}</strong><span>Adjusted booking value after refunds, discounts and fixed agent commission. This is not accounting profit.</span></div>
        <div className="money-hero-grid">
          <div><span>Adjusted booking value</span><b>{formatINR(financials.payable)}</b></div>
          <div><span>Amount collected</span><b>{formatINR(financials.collected)}</b></div>
          <div><span>Guest balance pending</span><b>{formatINR(financials.balance)}</b></div>
          <div><span>Blocked potential</span><b>{formatINR(blocked.reduce((sum, booking) => sum + Number(booking.total_amount), 0))}</b></div>
        </div>
      </section>

      <section className="metric-grid report-metrics">
        <ReportMetric label="Commission fixed" value={formatINR(commissionFixed)} />
        <ReportMetric label="Commission paid" value={formatINR(commissionPaid)} />
        <ReportMetric label="Commission outstanding" value={formatINR(commissionFixed - commissionPaid)} />
        <ReportMetric label="Booking count" value={eligible.length} />
        <ReportMetric label="Average booking value" value={formatINR(eligible.length ? financials.payable / eligible.length : 0)} />
        <ReportMetric label="Guest balance" value={formatINR(financials.balance)} />
      </section>

      <div className="dashboard-grid">
        <section className="panel">
          <div className="panel-heading"><div><p className="eyebrow">Check-in month</p><h3>Net income trend</h3></div></div>
          <div className="bar-chart">
            {trend.length ? trend.map(([month, value]) => (
              <div className="bar-column" key={month}>
                <span className="bar-value">{formatINR(value.net)}</span>
                <div className="bar-track"><div className="bar-fill" style={{ height: `${Math.max(5, (value.net / maxNet) * 100)}%` }} /></div>
                <strong>{new Intl.DateTimeFormat("en", { month: "short", year: "2-digit" }).format(new Date(`${month}-01T00:00:00`))}</strong>
              </div>
            )) : <div className="empty-state"><strong>No confirmed income yet</strong><span>The trend starts with the first confirmed booking.</span></div>}
          </div>
        </section>
        <section className="panel">
          <div className="panel-heading"><div><p className="eyebrow">Mix</p><h3>Income composition</h3></div></div>
          <div className="rollup-list">
            <Rollup title="By source" values={sourceRollup} />
            <Rollup title="By category" values={categoryRollup} />
            <Rollup title="Status breakdown" values={statusRollup} countOnly />
          </div>
        </section>
      </div>

      <section className="panel" style={{ marginTop: 20 }}>
        <div className="panel-heading"><div><p className="eyebrow">Monthly ledger</p><h3>Check-in month summary</h3></div></div>
        <div className="data-table-wrap" style={{ border: 0, borderRadius: 0 }}>
          <table className="data-table mobile-card-table report-table"><thead><tr><th>Month</th><th>Bookings</th><th>Gross</th><th>Commission</th><th>Net booking income</th></tr></thead>
            <tbody>{trend.map(([month, value]) => <tr key={month}><td data-label="Month"><strong>{new Intl.DateTimeFormat("en", { month: "long", year: "numeric" }).format(new Date(`${month}-01T00:00:00`))}</strong></td><td data-label="Bookings">{value.count}</td><td className="money" data-label="Gross">{formatINR(value.gross)}</td><td className="money" data-label="Commission">{formatINR(value.gross - value.net)}</td><td className="money money-strong table-primary" data-label="Net income">{formatINR(value.net)}</td></tr>)}</tbody>
          </table>
        </div>
      </section>
    </AppShell>
  );
}

function ReportMetric({ label, value }: { label: string; value: string | number }) {
  return <div className="metric-card"><span style={{ marginTop: 0 }}>{label}</span><strong className="metric-compact">{value}</strong></div>;
}

function rollup<T>(items: T[], key: (item: T) => string) {
  const result = new Map<string, { count: number; value: number }>();
  items.forEach((item) => {
    const name = key(item);
    const current = result.get(name) ?? { count: 0, value: 0 };
    current.count += 1;
    current.value += Number((item as { total_amount?: number }).total_amount ?? 0);
    result.set(name, current);
  });
  return [...result.entries()].sort(([, a], [, b]) => b.value - a.value);
}

function Rollup({ title, values, countOnly = false }: { title: string; values: Array<[string, { count: number; value: number }]>; countOnly?: boolean }) {
  return <div><p className="card-label">{title}</p>{values.map(([label, item]) => <div className="rollup-row" key={label}><span>{label.replaceAll("_", " ")}</span><b>{countOnly ? item.count : formatINR(item.value)}</b></div>)}</div>;
}
