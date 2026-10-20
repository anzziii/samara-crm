import Link from "next/link";
import {
  ArrowRight,
  BedDouble,
  CalendarClock,
  CheckCircle2,
  LogIn,
  LogOut,
  Plus,
  TimerReset,
  UsersRound,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { AuthScreen } from "@/components/AuthScreen";
import { TodayOperations, type TodayOperationBooking } from "@/components/TodayOperations";
import { ActionCenter, type ActionItem } from "@/components/ActionCenter";
import { formatDate, latestReversibleGuestPayment, paymentBalance } from "@/lib/domain";
import { getServerSupabase, hasSupabaseConfig } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

type DashboardBooking = {
  id: string;
  reference: string;
  guest_name: string;
  phone_display: string;
  checkin_date: string;
  checkout_date: string;
  adults: number;
  children: number;
  status: string;
  total_amount: number;
  commission_fixed: number;
  block_expires_at: string | null;
  agent_id: string | null;
  agents?: { name?: string | null } | null;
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
    .select("id, email, full_name, role, is_active")
    .eq("id", userId)
    .maybeSingle();

  if (!profile?.is_active) {
    return <AuthScreen configured denied email={typeof claims?.email === "string" ? claims.email : undefined} />;
  }

  const now = new Date();
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  const weekday = new Intl.DateTimeFormat("en", {
    weekday: "long",
    timeZone: "Asia/Kolkata",
  }).format(now);
  const weekEnd = new Date(`${today}T00:00:00`);
  weekEnd.setDate(weekEnd.getDate() + 7);
  const weekEndIso = weekEnd.toISOString().slice(0, 10);

  const [bookingsResult, unitsResult, paymentResult, commissionResult, confirmationsResult, automationResult] = await Promise.all([
    supabase
      .from("bookings")
      .select("id, reference, guest_name, phone_display, checkin_date, checkout_date, adults, children, status, total_amount, commission_fixed, agent_id, block_expires_at, agents(name), booking_units(units(code))")
      .neq("status", "cancelled")
      .order("checkin_date", { ascending: true })
      .limit(250),
    supabase.from("units").select("id, code").eq("is_active", true),
    supabase.from("guest_payment_transactions").select("id, amount, direction, booking_id, reference, paid_at"),
    supabase.from("commission_payment_transactions").select("amount, booking_id"),
    supabase.from("confirmation_versions").select("booking_id"),
    supabase.from("resort_settings").select("auto_stay_status, auto_guest_payment").eq("id", true).single(),
  ]);

  const bookings = (bookingsResult.data ?? []) as DashboardBooking[];
  const paymentsByBooking = new Map<
    string,
    Array<{
      id: string;
      amount: number;
      direction: string;
      reference: string | null;
      paid_at: string;
    }>
  >();
  (paymentResult.data ?? []).forEach((payment) => {
    const transactions = paymentsByBooking.get(payment.booking_id) ?? [];
    transactions.push({
      id: payment.id,
      amount: Number(payment.amount),
      direction: payment.direction,
      reference: payment.reference,
      paid_at: payment.paid_at,
    });
    paymentsByBooking.set(payment.booking_id, transactions);
  });
  const commissionPaidByBooking = new Map<string, number>();
  (commissionResult.data ?? []).forEach((payment) => {
    commissionPaidByBooking.set(
      payment.booking_id,
      (commissionPaidByBooking.get(payment.booking_id) ?? 0) + Number(payment.amount),
    );
  });

  const todayOperations = bookings
    .filter(
      (booking) =>
        booking.status !== "blocked" &&
        booking.checkin_date <= today &&
        booking.checkout_date >= today,
    )
    .map((booking): TodayOperationBooking => {
      const bookingPayments = paymentsByBooking.get(booking.id) ?? [];
      const financials = paymentBalance(Number(booking.total_amount), bookingPayments);
      const reversiblePayment = latestReversibleGuestPayment(bookingPayments);
      const phase: TodayOperationBooking["phase"] =
        booking.checkout_date === today
          ? "departure"
          : booking.checkin_date === today
            ? "arrival"
            : "in_house";
      return {
        id: booking.id,
        reference: booking.reference,
        guestName: booking.guest_name,
        phone: booking.phone_display,
        checkinDate: booking.checkin_date,
        checkoutDate: booking.checkout_date,
        status: booking.status,
        units: unitSummaryFromBooking(booking),
        guests: Number(booking.adults) + Number(booking.children),
        agentId: booking.agent_id,
        agentName: booking.agents?.name ?? null,
        guestBalance: financials.balance,
        reversiblePaymentId: reversiblePayment?.id ?? null,
        reversiblePaymentAmount: Number(reversiblePayment?.amount ?? 0),
        commissionBalance: Math.max(
          0,
          Number(booking.commission_fixed) - (commissionPaidByBooking.get(booking.id) ?? 0),
        ),
        phase,
      };
    });

  const checkedIn = bookings.filter(
    (booking) =>
      booking.status === "checked_in" &&
      booking.checkin_date <= today &&
      booking.checkout_date >= today,
  );
  const reservedToday = bookings.filter(
    (booking) =>
      ["confirmed", "blocked", "checked_in"].includes(booking.status) &&
      booking.checkin_date <= today &&
      booking.checkout_date > today,
  );
  const reservedUnits = new Set(
    reservedToday.flatMap((booking) =>
      booking.booking_units?.map((item) => item.units?.code).filter(Boolean) ?? [],
    ),
  );
  const totalUnits = unitsResult.data?.length ?? 5;
  const pendingArrivals = bookings.filter(
    (booking) => booking.checkin_date === today && booking.status === "confirmed",
  ).length;
  const pendingDepartures = bookings.filter(
    (booking) => booking.checkout_date === today && booking.status === "checked_in",
  ).length;
  const guestsInHouse = checkedIn.reduce(
    (sum, booking) => sum + Number(booking.adults) + Number(booking.children),
    0,
  );
  const blocksToday = bookings.filter(
    (booking) =>
      booking.status === "blocked" &&
      booking.checkin_date <= today &&
      booking.checkout_date > today,
  ).length;
  const upcoming = bookings
    .filter((booking) => booking.checkin_date > today && booking.checkin_date <= weekEndIso)
    .slice(0, 6);
  const confirmedBookingIds = new Set((confirmationsResult.data ?? []).map((row) => row.booking_id));
  const actionItems: ActionItem[] = [];
  for (const booking of bookings) {
    const financials = paymentBalance(Number(booking.total_amount), paymentsByBooking.get(booking.id) ?? []);
    if (booking.status === "confirmed" && booking.checkin_date < today) {
      actionItems.push({
        id: `late-${booking.id}`,
        title: `${booking.reference} is past check-in`,
        detail: `${booking.guest_name} was due ${formatDate(booking.checkin_date)}.`,
        href: `/bookings/${booking.id}`,
        action: "Review",
        tone: "urgent",
      });
    } else if (booking.status === "checked_in" && booking.checkout_date < today) {
      actionItems.push({
        id: `checkout-${booking.id}`,
        title: `${booking.reference} is past check-out`,
        detail: `${booking.guest_name} should have departed ${formatDate(booking.checkout_date)}.`,
        href: `/bookings/${booking.id}`,
        action: "Check out",
        tone: "urgent",
      });
    }
    if (!automationResult.data?.auto_guest_payment && booking.checkin_date === today && ["confirmed", "checked_in"].includes(booking.status) && financials.balance > 0) {
      actionItems.push({
        id: `balance-${booking.id}`,
        title: `${booking.reference} has a guest balance`,
        detail: `${booking.guest_name} · ₹${financials.balance.toLocaleString("en-IN")} due.`,
        href: `/bookings/${booking.id}`,
        action: "Settle",
        tone: "warning",
      });
    }
    if (booking.status === "blocked" && booking.block_expires_at) {
      const hours = (new Date(booking.block_expires_at).getTime() - now.getTime()) / 3_600_000;
      if (hours <= 24) {
        actionItems.push({
          id: `block-${booking.id}`,
          title: `${booking.reference} hold ${hours <= 0 ? "expired" : "expires soon"}`,
          detail: `${booking.guest_name} · ${hours <= 0 ? "Review immediately" : `${Math.max(1, Math.ceil(hours))} hours remaining`}.`,
          href: `/bookings/${booking.id}`,
          action: "Review hold",
          tone: hours <= 0 ? "urgent" : "warning",
        });
      }
    }
    if (
      booking.status === "confirmed" &&
      booking.checkin_date >= today &&
      booking.checkin_date <= weekEndIso &&
      !confirmedBookingIds.has(booking.id)
    ) {
      actionItems.push({
        id: `confirmation-${booking.id}`,
        title: `${booking.reference} needs confirmation`,
        detail: `${booking.guest_name} arrives ${formatDate(booking.checkin_date)}.`,
        href: `/bookings/${booking.id}`,
        action: "Generate",
        tone: "info",
      });
    }
  }
  actionItems.sort((a, b) => ({ urgent: 0, warning: 1, info: 2 }[a.tone] - { urgent: 0, warning: 1, info: 2 }[b.tone]));

  return (
    <AppShell profile={profile}>
      <div className="daily-workspace">
      <div className="dashboard-heading home-operations-heading">
        <div>
          <p className="eyebrow">{weekday} · {formatDate(today)}</p>
          <h2>Today at Samara</h2>
          <p className="muted">Arrivals, stays, departures and essential settlements in one place.</p>
        </div>
        <Link href="/bookings/new" className="button button-primary mobile-dashboard-action">
          <Plus size={18} /> New booking
        </Link>
      </div>

      <section className="property-pulse" aria-label="Current property situation">
        <PulseMetric label="Due to arrive" value={pendingArrivals} icon={LogIn} tone="green" />
        <PulseMetric label="Guests in house" value={guestsInHouse} icon={UsersRound} tone="ink" />
        <PulseMetric label="Due to depart" value={pendingDepartures} icon={LogOut} tone="blue" />
        <PulseMetric label="Units available" value={`${Math.max(0, totalUnits - reservedUnits.size)} / ${totalUnits}`} icon={BedDouble} tone="green" />
        {blocksToday > 0 && <PulseMetric label="Active holds today" value={blocksToday} icon={TimerReset} tone="amber" />}
      </section>

      <TodayOperations bookings={todayOperations} canEdit={profile.role !== "owner_viewer"} autoStayStatus={automationResult.data?.auto_stay_status ?? false} autoGuestPayment={automationResult.data?.auto_guest_payment ?? false} />

      <ActionCenter items={actionItems.slice(0, 10)} />

      <section className="home-support-grid">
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
              <p className="eyebrow">Shortcuts</p>
              <h3>Go anywhere</h3>
            </div>
          </div>
          <div className="quick-actions">
            <Link href="/bookings/new"><Plus size={20} /><span><b>Create booking</b><small>Fast one-page entry</small></span><ArrowRight size={17} /></Link>
            <Link href="/calendar"><CalendarClock size={20} /><span><b>Check availability</b><small>Dates, units and daily type</small></span><ArrowRight size={17} /></Link>
            <Link href="/bookings"><CheckCircle2 size={20} /><span><b>Manage all bookings</b><small>Search, edit and confirm</small></span><ArrowRight size={17} /></Link>
          </div>
        </div>
      </section>
      </div>
    </AppShell>
  );
}

function PulseMetric({
  label,
  value,
  icon: Icon,
  tone,
}: {
  label: string;
  value: string | number;
  icon: typeof LogIn;
  tone: string;
}) {
  return (
    <div className={`pulse-card tone-${tone}`}>
      <div className="metric-icon"><Icon size={19} /></div>
      <span>{label}</span>
      <strong>{value}</strong>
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
  const oneBedroom = codes.filter((code) => code.startsWith("1BH")).length;
  const twoBedroom = codes.filter((code) => code.startsWith("2BH")).length;
  return [
    twoBedroom ? `2BH × ${twoBedroom}` : "",
    oneBedroom ? `1BH × ${oneBedroom}` : "",
  ].filter(Boolean).join(", ") || "No unit selected";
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
