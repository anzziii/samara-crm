import Link from "next/link";
import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { AvailabilityPngShare } from "@/components/AvailabilityPngShare";
import { FitSheet } from "@/components/FitSheet";
import { requireProfile } from "@/lib/auth";
import {
  addDays,
  CALENDAR_BOOKING_STATUSES,
  dailyCategoryTag,
  dateInTimeZone,
  LIVE_AVAILABILITY_STATUSES,
  toISODate,
  type BookingCategory,
} from "@/lib/domain";

export const dynamic = "force-dynamic";

export default async function CalendarPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { supabase, profile } = await requireProfile();
  const params = await searchParams;
  const today = dateInTimeZone();
  const monthParam = typeof params.month === "string" && /^\d{4}-\d{2}$/.test(params.month)
    ? params.month
    : today.slice(0, 7);
  const [year, month] = monthParam.split("-").map(Number);
  const firstDate = `${monthParam}-01`;
  const end = new Date(year, month, 1);
  const endDate = toISODate(end);
  const daysInMonth = new Date(year, month, 0).getDate();
  const shareLastDate = addDays(today, 30);
  const shareEndExclusive = addDays(today, 31);

  const [unitsResult, bookingsResult, shareBookingsResult] = await Promise.all([
    supabase.from("units").select("id, code, sort_order").eq("is_active", true).order("sort_order"),
    supabase
      .from("bookings")
      .select("id, reference, guest_name, category, status, checkin_date, checkout_date, booking_units(unit_id)")
      .lt("checkin_date", endDate)
      .gt("checkout_date", firstDate)
      .in("status", CALENDAR_BOOKING_STATUSES),
    supabase
      .from("bookings")
      .select("category, status, checkin_date, checkout_date, booking_units(unit_id)")
      .lt("checkin_date", shareEndExclusive)
      .gt("checkout_date", today)
      .in("status", LIVE_AVAILABILITY_STATUSES),
  ]);
  const units = unitsResult.data ?? [];
  const bookings = bookingsResult.data ?? [];
  const shareBookings = shareBookingsResult.data ?? [];
  const previous = new Date(year, month - 2, 1);
  const next = new Date(year, month, 1);
  const monthName = new Intl.DateTimeFormat("en", { month: "long", year: "numeric" }).format(new Date(year, month - 1, 1));
  const monthShort = new Intl.DateTimeFormat("en", { month: "short" }).format(new Date(year, month - 1, 1));
  const rows = Array.from({ length: daysInMonth }, (_, index) => {
    const date = `${monthParam}-${String(index + 1).padStart(2, "0")}`;
    const dayBookings = bookings.filter(
      (booking) => booking.checkin_date <= date && booking.checkout_date > date,
    );
    const categories = dayBookings
      .filter((booking) => booking.status !== "blocked")
      .map((booking) => booking.category as BookingCategory);
    return {
      date,
      day: String(index + 1).padStart(2, "0"),
      monthShort,
      weekday: new Intl.DateTimeFormat("en", { weekday: "short" }).format(new Date(`${date}T00:00:00`)),
      fullDate: new Intl.DateTimeFormat("en", { dateStyle: "full" }).format(new Date(`${date}T00:00:00`)),
      type: dailyCategoryTag(categories),
      units: units.map((unit) => {
        const booking = dayBookings.find((candidate) =>
          candidate.booking_units?.some((join: { unit_id?: string }) => join.unit_id === unit.id),
        );
        return { unit, booking };
      }),
    };
  });
  const shareRows = Array.from({ length: 31 }, (_, index) => {
    const date = addDays(today, index);
    const dayBookings = shareBookings.filter(
      (booking) => booking.checkin_date <= date && booking.checkout_date > date,
    );
    const categories = dayBookings
      .filter((booking) => booking.status !== "blocked")
      .map((booking) => booking.category as BookingCategory);
    return {
      date,
      day: date.slice(8, 10),
      weekday: new Intl.DateTimeFormat("en", { weekday: "short" }).format(new Date(`${date}T00:00:00`)),
      type: dailyCategoryTag(categories),
      statuses: units.map((unit) => {
        const booking = dayBookings.find((candidate) =>
          candidate.booking_units?.some((join: { unit_id?: string }) => join.unit_id === unit.id),
        );
        return booking
          ? booking.status === "blocked"
            ? "Blocked" as const
            : "Sold" as const
          : "Available" as const;
      }),
    };
  });

  return (
    <AppShell profile={profile}>
      <div className="page-heading">
        <div><p className="eyebrow">Live inventory</p><h2>Availability calendar</h2><p className="muted">Checkout day is immediately available for the next arrival.</p></div>
        <Link className="button button-primary mobile-redundant-action" href="/bookings/new">New booking</Link>
      </div>

      <div className="toolbar calendar-toolbar">
        <div className="calendar-month-controls">
          <Link className="icon-button" href={`/calendar?month=${monthKey(previous)}`} aria-label="Previous month"><ChevronLeft size={19} /></Link>
          <strong>{monthName}</strong>
          <Link className="icon-button" href={`/calendar?month=${monthKey(next)}`} aria-label="Next month"><ChevronRight size={19} /></Link>
          <Link className="button button-secondary calendar-today-button" href={`/calendar?month=${today.slice(0, 7)}#calendar-day-${today}`}>Today</Link>
        </div>
        <div className="calendar-toolbar-actions">
          {!shareBookingsResult.error && (
            <AvailabilityPngShare
              rangeKey={`${today}-to-${shareLastDate}`}
              rangeLabel={availabilityRangeLabel(today, shareLastDate)}
              today={today}
              units={units.map((unit) => unit.code)}
              rows={shareRows}
            />
          )}
          <Link href="/calendar/check" className="button button-secondary"><Search size={17} /> Quick check</Link>
        </div>
      </div>

      <FitSheet label={`${monthName} availability sheet`}>
        <div className="calendar-card">
          <div className="calendar-grid">
            <div className="calendar-cell header">Date</div>
            {units.map((unit) => <div className="calendar-cell header" key={unit.id}>{unit.code}</div>)}
            <div className="calendar-cell header">Type</div>
            {rows.flatMap((row) => {
              const isToday = row.date === today;
              return [
              <div className={`calendar-cell date ${row.date === today ? "today-date" : ""}`} id={`calendar-day-${row.date}`} key={`${row.date}-date`}>
                <time className="calendar-date" dateTime={row.date} title={row.fullDate} aria-current={isToday ? "date" : undefined}>
                  <strong>{row.day}</strong>
                  <span><b>{row.weekday}</b><small>{row.monthShort}</small></span>
                  {isToday && <em className="today-badge">Today</em>}
                </time>
              </div>,
              ...row.units.map(({ unit, booking }) => (
                <div className={`calendar-cell ${booking ? (booking.status === "blocked" ? "blocked" : "sold") : "available"}`} key={`${row.date}-${unit.id}`}>
                  {booking ? (
                    <Link href={`/bookings/${booking.id}`} title={`${booking.reference} · ${booking.guest_name}`}>
                      {booking.status === "blocked" ? "Blocked" : "Sold"}
                    </Link>
                  ) : (
                    <Link
                      href={`/bookings/new?checkin=${row.date}&checkout=${addDays(row.date, 1)}&unit=${unit.code}`}
                      aria-label={`Book ${unit.code} from ${row.fullDate}`}
                      title={`Create booking for ${unit.code}`}
                    >
                      Available
                    </Link>
                  )}
                </div>
              )),
              <div className="calendar-cell" key={`${row.date}-type`}>
                {row.type && <span className={`type-tag type-${row.type.toLowerCase()}`}>{row.type}</span>}
              </div>,
              ];
            })}
          </div>
        </div>
      </FitSheet>
      <div className="calendar-legend">
        <span><i className="legend-dot available" /> Available</span>
        <span><i className="legend-dot sold" /> Sold</span>
        <span><i className="legend-dot blocked" /> Blocked</span>
        <span className="muted">Family/Bachelors tags exclude unconfirmed blocks.</span>
      </div>
    </AppShell>
  );
}

function monthKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function availabilityRangeLabel(from: string, to: string) {
  const format = (value: string) =>
    new Intl.DateTimeFormat("en", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    }).format(new Date(`${value}T00:00:00Z`));
  return `${format(from)} – ${format(to)}`;
}
