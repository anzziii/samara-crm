import Link from "next/link";
import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { requireProfile } from "@/lib/auth";
import { dailyCategoryTag, toISODate, type BookingCategory } from "@/lib/domain";

export const dynamic = "force-dynamic";

export default async function CalendarPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { supabase, profile } = await requireProfile();
  const params = await searchParams;
  const now = new Date();
  const monthParam = typeof params.month === "string" && /^\d{4}-\d{2}$/.test(params.month)
    ? params.month
    : `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const [year, month] = monthParam.split("-").map(Number);
  const firstDate = `${monthParam}-01`;
  const end = new Date(year, month, 1);
  const endDate = toISODate(end);
  const daysInMonth = new Date(year, month, 0).getDate();

  const [unitsResult, bookingsResult] = await Promise.all([
    supabase.from("units").select("id, code, sort_order").eq("is_active", true).order("sort_order"),
    supabase
      .from("bookings")
      .select("id, reference, guest_name, category, status, checkin_date, checkout_date, booking_units(unit_id)")
      .lt("checkin_date", endDate)
      .gt("checkout_date", firstDate)
      .in("status", ["confirmed", "blocked", "checked_in"]),
  ]);
  const units = unitsResult.data ?? [];
  const bookings = bookingsResult.data ?? [];
  const previous = new Date(year, month - 2, 1);
  const next = new Date(year, month, 1);
  const monthName = new Intl.DateTimeFormat("en", { month: "long", year: "numeric" }).format(new Date(year, month - 1, 1));
  const monthShort = new Intl.DateTimeFormat("en", { month: "short" }).format(new Date(year, month - 1, 1));
  const today = toISODate(new Date());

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

  return (
    <AppShell profile={profile}>
      <div className="page-heading">
        <div><p className="eyebrow">Live inventory</p><h2>Availability calendar</h2><p className="muted">Checkout day is immediately available for the next arrival.</p></div>
        <Link className="button button-primary" href="/bookings/new">New booking</Link>
      </div>

      <div className="toolbar">
        <Link className="icon-button" href={`/calendar?month=${monthKey(previous)}`} aria-label="Previous month"><ChevronLeft size={19} /></Link>
        <strong style={{ minWidth: 170, textAlign: "center", fontFamily: "var(--font-fraunces)", fontSize: "1.1rem" }}>{monthName}</strong>
        <Link className="icon-button" href={`/calendar?month=${monthKey(next)}`} aria-label="Next month"><ChevronRight size={19} /></Link>
        <div style={{ flex: 1 }} />
        <Link href="/calendar/check" className="button button-secondary"><Search size={17} /> Quick check</Link>
      </div>

      <div className="calendar-card desktop-calendar" style={{ overflowX: "auto" }}>
        <div className="calendar-grid">
          <div className="calendar-cell header">Date</div>
          {units.map((unit) => <div className="calendar-cell header" key={unit.id}>{unit.code}</div>)}
          <div className="calendar-cell header">Type</div>
          {rows.flatMap((row) => [
            <div className={`calendar-cell date ${row.date === today ? "today-date" : ""}`} key={`${row.date}-date`}>
              <time className="calendar-date" dateTime={row.date} title={row.fullDate}>
                <strong>{row.day}</strong>
                <span><b>{row.monthShort}</b><small>{row.weekday}</small></span>
              </time>
            </div>,
            ...row.units.map(({ unit, booking }) => (
              <div className={`calendar-cell ${booking ? (booking.status === "blocked" ? "blocked" : "sold") : "available"}`} key={`${row.date}-${unit.id}`}>
                {booking ? <Link href={`/bookings/${booking.id}`} title={`${booking.reference} · ${booking.guest_name}`}>{booking.status === "blocked" ? "Blocked" : "Sold"}</Link> : "Available"}
              </div>
            )),
            <div className="calendar-cell" key={`${row.date}-type`}>
              {row.type && <span className={`type-tag type-${row.type.toLowerCase()}`}>{row.type}</span>}
            </div>,
          ])}
        </div>
      </div>
      <div className="mobile-calendar-list" aria-label={`${monthName} availability`}>
        {rows.map((row) => (
          <article className={row.date === today ? "mobile-calendar-day today" : "mobile-calendar-day"} key={`${row.date}-mobile`}>
            <header>
              <time dateTime={row.date} title={row.fullDate}>
                <strong>{row.day}</strong>
                <span><b>{row.monthShort}</b><small>{row.weekday}</small></span>
              </time>
              {row.type && <span className={`type-tag type-${row.type.toLowerCase()}`}>{row.type}</span>}
            </header>
            <div className="mobile-calendar-units">
              {row.units.map(({ unit, booking }) => {
                const state = booking ? (booking.status === "blocked" ? "blocked" : "sold") : "available";
                const content = (
                  <>
                    <b>{unit.code}</b>
                    <span>{booking ? (booking.status === "blocked" ? "Blocked" : "Sold") : "Available"}</span>
                  </>
                );
                return booking ? (
                  <Link
                    className={`mobile-unit-status ${state}`}
                    href={`/bookings/${booking.id}`}
                    title={`${booking.reference} · ${booking.guest_name}`}
                    key={unit.id}
                  >
                    {content}
                  </Link>
                ) : (
                  <div className={`mobile-unit-status ${state}`} key={unit.id}>{content}</div>
                );
              })}
            </div>
          </article>
        ))}
      </div>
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
