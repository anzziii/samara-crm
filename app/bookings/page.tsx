import Link from "next/link";
import { Download, Plus, Search } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { BookingConfirmationIcon } from "@/components/BookingConfirmationIcon";
import { FitSheet } from "@/components/FitSheet";
import { RecordTableRow } from "@/components/RecordTableRow";
import { StatusBadge } from "@/app/page";
import { requireProfile } from "@/lib/auth";
import { formatDate, formatINR, formatUnitSummary, paymentBalance } from "@/lib/domain";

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

  let query = supabase
    .from("bookings")
    .select("id, reference, guest_name, phone_display, checkin_date, checkout_date, category, status, total_amount, agents(name), booking_units(units(code)), guest_payment_transactions(amount, direction)")
    .order("checkin_date", { ascending: false })
    .limit(100);
  if (status) query = query.eq("status", status);
  const { data, error } = await query;
  let bookings = (data ?? []) as BookingRow[];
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
      <div className="page-heading">
        <div>
          <p className="eyebrow">Search & manage</p>
          <h2>Bookings</h2>
          <p className="muted">Every stay, payment balance and status in one place.</p>
        </div>
        {profile.role !== "owner_viewer" && (
          <Link href="/bookings/new" className="button button-primary"><Plus size={18} /><span>New booking</span></Link>
        )}
      </div>

      <form className="toolbar">
        <label className="search-field">
          <Search size={18} />
          <input name="q" defaultValue={queryText} placeholder="Reference, guest, phone or agent" aria-label="Search bookings" />
        </label>
        <select className="filter-select" name="status" defaultValue={status} aria-label="Filter by status">
          <option value="">All statuses</option>
          <option value="confirmed">Confirmed</option>
          <option value="blocked">Blocked</option>
          <option value="checked_in">Checked in</option>
          <option value="checked_out">Checked out</option>
          <option value="cancelled">Cancelled</option>
        </select>
        <button className="button button-secondary">Apply filters</button>
        <a className="button button-secondary" href="/api/exports/bookings"><Download size={17} /> CSV</a>
      </form>

      <FitSheet label="Bookings sheet">
        <div className="data-table-wrap">
          <table className="data-table bookings-table">
            <thead>
              <tr>
                <th>Reference</th><th>Guest</th><th>Stay</th><th>Units</th><th>Status</th>
                <th>Total</th><th>Collected</th><th>Balance</th>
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
                    <td className="money money-strong">{formatINR(financials.balance)}</td>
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
      {error && <div className="notice notice-error" style={{ marginTop: 16 }}>Could not load bookings: {error.message}</div>}
    </AppShell>
  );
}
