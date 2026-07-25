import Link from "next/link";
import {
  ArrowRight,
  BedDouble,
  CalendarClock,
  IndianRupee,
  LogIn,
  LogOut,
  Plus,
  TimerReset,
  WalletCards,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { AuthScreen } from "@/components/AuthScreen";
import { formatDate, formatINR, paymentBalance } from "@/lib/domain";
import { getServerSupabase, hasSupabaseConfig } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

type DashboardBooking = {
  id: string;
  reference: string;
  guest_name: string;
  checkin_date: string;
  checkout_date: string;
  status: string;
  total_amount: number;
  booking_units?: Array<{ units?: { code?: string } | null }>;
};

export default async function Home() {
  const configured = hasSupabaseConfig();
  if (!configured) return <AuthScreen configured={false} />;

  const supabase = await getServerSupabase();
  if (!supabase) return <AuthScreen configured={false} />;

  const { data: authData } = await supabase.auth.getClaims();
  const claims = authData?.claims;
  const userId = typeof claims?.sub === "string" ? claims.sub : "";
  if (!userId) return <AuthScreen configured />;

  const { data: profile } = await supabase
    .from("profiles")
    .select("email, full_name, role, is_active")
    .eq("id", userId)
    .maybeSingle();

  if (!profile?.is_active) {
    return <AuthScreen configured denied email={typeof claims?.email === "string" ? claims.email : undefined} />;
  }

  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const weekday = new Intl.DateTimeFormat("en", {
    weekday: "long",
    timeZone: "Asia/Kolkata",
  }).format(new Date());
  const weekEnd = new Date(`${today}T00:00:00`);
  weekEnd.setDate(weekEnd.getDate() + 7);
  const weekEndIso = weekEnd.toISOString().slice(0, 10);

  const [bookingsResult, unitsResult, paymentResult, commissionResult] = await Promise.all([
    supabase
      .from("bookings")
      .select("id, reference, guest_name, checkin_date, checkout_date, status, total_amount, commission_fixed, booking_units(units(code))")
      .neq("status", "cancelled")
      .order("checkin_date", { ascending: true })
      .limit(200),
    supabase.from("units").select("id, code").eq("is_active", true),
    supabase.from("guest_payment_transactions").select("amount, direction, booking_id"),
    supabase.from("commission_payment_transactions").select("amount, booking_id"),
  ]);

  const bookings = (bookingsResult.data ?? []) as DashboardBooking[];
  const activeRevenue = bookings.filter((booking) =>
    ["confirmed", "checked_in", "checked_out"].includes(booking.status),
  );
  const commissionFixed = (bookingsResult.data ?? [])
    .filter((booking) => ["confirmed", "checked_in", "checked_out"].includes(booking.status))
    .reduce((sum, booking) => sum + Number(booking.commission_fixed), 0);
  const paymentsByBooking = new Map<string, Array<{ amount: number; direction: string }>>();
  (paymentResult.data ?? []).forEach((payment) => {
    const transactions = paymentsByBooking.get(payment.booking_id) ?? [];
    transactions.push({ amount: Number(payment.amount), direction: payment.direction });
    paymentsByBooking.set(payment.booking_id, transactions);
  });
  const dashboardFinancials = activeRevenue.reduce(
    (summary, booking) => {
      const financials = paymentBalance(Number(booking.total_amount), paymentsByBooking.get(booking.id) ?? []);
      summary.collected += financials.collected;
      summary.balance += financials.balance;
      summary.payable += financials.payable;
      return summary;
    },
    { collected: 0, balance: 0, payable: 0 },
  );
  const commissionPaid = (commissionResult.data ?? []).reduce(
    (sum, payment) => sum + Number(payment.amount),
    0,
  );
  const todayArrivals = bookings.filter((booking) => booking.checkin_date === today);
  const todayDepartures = bookings.filter((booking) => booking.checkout_date === today);
  const occupied = bookings.filter(
    (booking) =>
      booking.checkin_date <= today &&
      booking.checkout_date > today &&
      ["confirmed", "checked_in"].includes(booking.status),
  );
  const occupiedUnits = new Set(
    occupied.flatMap((booking) =>
      booking.booking_units?.map((item) => item.units?.code).filter(Boolean) ?? [],
    ),
  );
  const upcoming = bookings
    .filter((booking) => booking.checkin_date >= today && booking.checkin_date <= weekEndIso)
    .slice(0, 6);
  const blocks = bookings.filter((booking) => booking.status === "blocked");

  return (
    <AppShell profile={profile}>
      <div className="dashboard-heading">
        <div>
          <p className="eyebrow">{weekday} operations overview</p>
          <h2>Good day, {profile.full_name?.split(" ")[0] || "Samara"}.</h2>
          <p className="muted">Here’s what needs attention across the resort.</p>
        </div>
        <Link href="/bookings/new" className="button button-primary mobile-dashboard-action">
          <Plus size={18} /> New booking
        </Link>
      </div>

      {profile.role !== "booking_staff" && (
        <section className="money-hero">
          <div>
            <p className="eyebrow eyebrow-light">Net booking income</p>
            <strong>{formatINR(dashboardFinancials.payable - commissionFixed)}</strong>
            <span>Adjusted booking value minus fixed agent commission</span>
          </div>
          <div className="money-hero-grid">
            <div><span>Booking value</span><b>{formatINR(dashboardFinancials.payable)}</b></div>
            <div><span>Collected</span><b>{formatINR(dashboardFinancials.collected)}</b></div>
            <div><span>Guest balance</span><b>{formatINR(dashboardFinancials.balance)}</b></div>
            <div><span>Commission outstanding</span><b>{formatINR(commissionFixed - commissionPaid)}</b></div>
          </div>
          <Link href="/reports" className="hero-link">Open owner reports <ArrowRight size={16} /></Link>
        </section>
      )}

      <section className="metric-grid">
        <Metric label="Today's arrivals" value={todayArrivals.length} icon={LogIn} tone="green" />
        <Metric label="Today's departures" value={todayDepartures.length} icon={LogOut} tone="blue" />
        <Metric label="Occupied units" value={`${occupiedUnits.size} / ${unitsResult.data?.length ?? 5}`} icon={BedDouble} tone="ink" />
        <Metric label="Available now" value={(unitsResult.data?.length ?? 5) - occupiedUnits.size} icon={CalendarClock} tone="green" />
        <Metric label="Active blocks" value={blocks.length} icon={TimerReset} tone="amber" />
        <Metric label="Guest balance" value={formatINR(dashboardFinancials.balance)} icon={WalletCards} tone="amber" compact />
      </section>

      <section className="dashboard-grid">
        <div className="panel">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">Coming up</p>
              <h3>Next 7 days</h3>
            </div>
            <Link href="/calendar">View calendar</Link>
          </div>
          {upcoming.length ? (
            <div className="arrival-list">
              {upcoming.map((booking) => (
                <Link key={booking.id} href={`/bookings/${booking.id}`} className="arrival-row">
                  <div className="date-tile">
                    <strong>{new Date(`${booking.checkin_date}T00:00:00`).getDate()}</strong>
                    <span>{new Intl.DateTimeFormat("en", { month: "short" }).format(new Date(`${booking.checkin_date}T00:00:00`))}</span>
                  </div>
                  <div className="arrival-main">
                    <strong>{booking.guest_name}</strong>
                    <span>{booking.reference} · {unitSummaryFromBooking(booking)}</span>
                  </div>
                  <StatusBadge status={booking.status} />
                </Link>
              ))}
            </div>
          ) : (
            <EmptyState title="No arrivals in the next seven days" copy="New confirmed bookings will appear here." />
          )}
        </div>

        <div className="panel">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">Quick actions</p>
              <h3>Keep operations moving</h3>
            </div>
          </div>
          <div className="quick-actions">
            <Link href="/bookings/new"><Plus size={20} /><span><b>Create booking</b><small>Fast one-page entry</small></span><ArrowRight size={17} /></Link>
            <Link href="/calendar"><CalendarClock size={20} /><span><b>Check availability</b><small>Dates, units and daily type</small></span><ArrowRight size={17} /></Link>
            <Link href="/bookings?balance=outstanding"><IndianRupee size={20} /><span><b>Pending balances</b><small>Follow up before arrival</small></span><ArrowRight size={17} /></Link>
          </div>
        </div>
      </section>
    </AppShell>
  );
}

function Metric({
  label,
  value,
  icon: Icon,
  tone,
  compact = false,
}: {
  label: string;
  value: string | number;
  icon: typeof LogIn;
  tone: string;
  compact?: boolean;
}) {
  return (
    <div className={`metric-card tone-${tone}`}>
      <div className="metric-icon"><Icon size={20} /></div>
      <span>{label}</span>
      <strong className={compact ? "metric-compact" : ""}>{value}</strong>
    </div>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const label = status.replace("_", " ").replace(/\b\w/g, (char) => char.toUpperCase());
  return <span className={`status-badge status-${status}`}>{label}</span>;
}

function unitSummaryFromBooking(booking: DashboardBooking) {
  const codes =
    booking.booking_units?.map((item) => item.units?.code).filter((code): code is string => Boolean(code)) ?? [];
  if (codes.length === 5) return "Full Property";
  return codes.join(", ") || `${formatDate(booking.checkin_date)} stay`;
}

function EmptyState({ title, copy }: { title: string; copy: string }) {
  return (
    <div className="empty-state">
      <BedDouble size={28} />
      <strong>{title}</strong>
      <span>{copy}</span>
    </div>
  );
}
