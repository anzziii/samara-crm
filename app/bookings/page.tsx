import Link from "next/link";
import { Download, Plus, Search } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { BookingConfirmationIcon } from "@/components/BookingConfirmationIcon";
import { FitSheet } from "@/components/FitSheet";
import { RecordTableRow } from "@/components/RecordTableRow";
import { StatusBadge } from "@/app/page";
import { requireProfile } from "@/lib/auth";
import { dateInTimeZone, formatDate, formatINR, formatUnitSummary, paymentBalance } from "@/lib/domain";

export const dynamic = "force-dynamic";

type BookingRow = {
  id: string;
  reference: string;
  guest_name: string;
  phone_display: string;
  checkin_date: string;
  checkout_date: string;
  category: string;
  status: string;
  total_amount: number;
  agents?: { name?: string } | null;
  booking_units?: Array<{ units?: { code?: string } | null }>;
  guest_payment_transactions?: Array<{ amount: number; direction: string }>;
};

export default async function BookingsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { supabase, profile } = await requireProfile();
  const params = await searchParams;
  const status = typeof params.status === "string" ? params.status : "";
  const queryText = typeof params.q === "string" ? params.q.trim().toLowerCase() : "";
  const requestedMonth = typeof params.month === "string" ? params.month : "";
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(requestedMonth) ? requestedMonth : "";
  const currentMonth = dateInTimeZone().slice(0, 7);
  function monthFilterHref(value: string) {
    const filters = new URLSearchParams();
    if (queryText) filters.set("q", queryText);
    if (status) filters.set("status", status);
    if (value) filters.set("month", value);
    return `/bookings${filters.size ? `?${filters}` : ""}`;
  }

  let query = supabase
    .from("bookings")
    .select("id, reference, guest_name, phone_display, checkin_date, checkout_date, category, status, total_amount, agents(name), booking_units(units(code)), guest_payment_transactions(amount, direction)")
    .order("checkin_date", { ascending: false })
    .limit(100);
  if (status) query = query.eq("status", status);
  if (month) {
    query = query
      .gte("checkin_date", `${month}-01`)
      .lt("checkin_date", `${nextMonth(month)}-01`);
  }
  const [
    { data, error },
    { data: bookingDateRows },
  ] = await Promise.all([
    query,
    supabase
      .from("bookings")
      .select("checkin_date")
      .order("checkin_date", { ascending: false })
      .limit(1000),
  ]);
  let bookings = (data ?? []) as BookingRow[];
  const availableMonths = Array.from(
    new Set(
      (bookingDateRows ?? [])
        .map((booking) => String(booking.checkin_date).slice(0, 7))
        .filter((value) => /^\d{4}-(0[1-9]|1[0-2])$/.test(value)),
    ),
  );
  if (month && !availableMonths.includes(month)) availableMonths.push(month);
  availableMonths.sort((a, b) => b.localeCompare(a));
  if (queryText) {
    bookings = bookings.filter((booking) =>
      [
        booking.reference,
        booking.guest_name,
        booking.phone_display,
        booking.agents?.name ?? "",
      ]
        .join(" ")
        .toLowerCase()
        .includes(queryText),
    );
  }

  return (
    <AppShell profile={profile}>
      <div className="page-heading bookings-heading">
        <div>
          <p className="eyebrow">Search & manage</p>
          <h2>Bookings</h2>
          <p className="muted">Every stay, payment balance and status in one place.</p>
        </div>
        {profile.role !== "owner_viewer" && (
          <Link href="/bookings/new" className="button button-primary mobile-redundant-action"><Plus size={18} /><span>New booking</span></Link>
        )}
      </div>

      <form key={`${status}:${month}:${queryText}`} className="toolbar bookings-toolbar" role="search" aria-label="Find bookings">
        <label className="search-field">
          <Search size={18} />
          <input name="q" defaultValue={queryText} placeholder="Reference, guest, phone or agent" aria-label="Search bookings" />
        </label>
        <div className="booking-filter-controls">
          <label className="booking-filter-field">
            <span>Status</span>
          <select className="filter-select" name="status" defaultValue={status} aria-label="Filter by status">
            <option value="">All statuses</option>
            <option value="confirmed">Confirmed</option>
            <option value="blocked">Blocked</option>
            <option value="checked_in">Checked in</option>
            <option value="checked_out">Checked out</option>
            <option value="cancelled">Cancelled</option>
          </select>
          </label>
          <label className="booking-filter-field">
            <span>Check-in month</span>
          <select className="filter-select" name="month" defaultValue={month} aria-label="Filter by check-in month">
            <option value="">All months</option>
            {availableMonths.map((value) => (
              <option value={value} key={value}>{monthLabel(value)}</option>
            ))}
          </select>
          </label>
          <button className="button button-primary">Apply filters</button>
          {(queryText || status || month) && <Link className="button button-quiet" href="/bookings">Clear filters</Link>}
        </div>
        <div className="booking-toolbar-footer">
        <nav className="booking-date-shortcuts" aria-label="Booking date shortcuts">
          <Link href={monthFilterHref("")} aria-current={!month ? "page" : undefined}>All dates</Link>
          <Link href={monthFilterHref(currentMonth)} aria-current={month === currentMonth ? "page" : undefined}>This month</Link>
          <Link href={monthFilterHref(nextMonth(currentMonth))} aria-current={month === nextMonth(currentMonth) ? "page" : undefined}>Next month</Link>
        </nav>
          <a className="button button-quiet booking-export" href="/api/exports/bookings" aria-label="Export bookings as CSV"><Download size={17} /> CSV</a>
        </div>
      </form>

      <FitSheet label="Bookings sheet" hint={`${bookings.length} booking${bookings.length === 1 ? "" : "s"} · Open a row for details and PDF actions.`}>
        <div className="data-table-wrap">
          <table className="data-table bookings-table">
            <caption className="sr-only">Bookings, stay dates, status and guest payments. Select a booking row to open its details.</caption>
            <thead>
              <tr>
                <th scope="col">Reference</th><th scope="col">Guest</th><th scope="col">Stay</th><th scope="col">Units</th><th scope="col">Status</th>
                <th scope="col" className="money">Total</th><th scope="col" className="money">Collected</th><th scope="col" className="money">Balance</th>
              </tr>
            </thead>
            <tbody>
              {bookings.map((booking) => {
                const financials = paymentBalance(Number(booking.total_amount), booking.guest_payment_transactions ?? []);
                const unitCodes =
                  booking.booking_units?.map((item) => item.units?.code).filter((code): code is string => Boolean(code)) ?? [];
                return (
                  <RecordTableRow
                    key={booking.id}
                    href={`/bookings/${booking.id}`}
                    label={`Open booking ${booking.reference} for ${booking.guest_name}`}
                  >
                    <td>
                      <span className="booking-reference-actions">
                        <Link className="table-primary" href={`/bookings/${booking.id}`}>{booking.reference}</Link>
                        {profile.role !== "owner_viewer" && (
                          <BookingConfirmationIcon bookingId={booking.id} bookingReference={booking.reference} />
                        )}
                      </span>
                    </td>
                    <td><strong>{booking.guest_name}</strong><br /><span className="muted">{booking.phone_display}</span></td>
                    <td>{formatDate(booking.checkin_date)}<br /><span className="muted">to {formatDate(booking.checkout_date)}</span></td>
                    <td>{formatUnitSummary(unitCodes)}</td>
                    <td><StatusBadge status={booking.status} /></td>
                    <td className="money">{formatINR(booking.total_amount)}</td>
                    <td className="money">{formatINR(financials.collected)}</td>
                    <td className={`money money-strong ${financials.balance > 0 ? "balance-outstanding" : "balance-settled"}`}>{formatINR(financials.balance)}</td>
                  </RecordTableRow>
                );
              })}
              {!bookings.length && (
                <tr><td colSpan={8}><div className="empty-state"><Search size={26} /><strong>No bookings found</strong><span>Try a broader search or create a new booking.</span></div></td></tr>
              )}
            </tbody>
          </table>
        </div>
      </FitSheet>
      {error && <div className="notice notice-error" role="alert" style={{ marginTop: 16 }}>Could not load bookings: {error.message}</div>}
    </AppShell>
  );
}

function nextMonth(month: string) {
  const [year, monthNumber] = month.split("-").map(Number);
  return monthNumber === 12
    ? `${year + 1}-01`
    : `${year}-${String(monthNumber + 1).padStart(2, "0")}`;
}

function monthLabel(month: string) {
  return new Intl.DateTimeFormat("en-GB", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${month}-01T00:00:00Z`));
}
