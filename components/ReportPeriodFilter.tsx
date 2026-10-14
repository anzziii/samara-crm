"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { CalendarDays, ChevronLeft, ChevronRight, Filter } from "lucide-react";
import { reportMonthLabel, shiftReportMonth } from "@/lib/report-period";

type ReportPeriodFilterProps = {
  initialFrom: string;
  initialTo: string;
  summary: string;
  initialMonth: string;
  currentMonth: string;
  months: string[];
};

function displayDate(value: string) {
  if (!value) return "Select date";

  const [year, month, day] = value.split("-");
  return `${day}/${month}/${year}`;
}

export function ReportPeriodFilter({ initialFrom, initialTo, initialMonth, currentMonth, months, summary }: ReportPeriodFilterProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [from, setFrom] = useState(initialFrom);
  const [to, setTo] = useState(initialTo);
  const showingAll = initialMonth === "all";
  const navigationMonth = initialMonth && !showingAll ? initialMonth : currentMonth;
  const previousMonth = shiftReportMonth(navigationMonth, -1);
  const nextMonth = shiftReportMonth(navigationMonth, 1);

  return (
    <section className="panel report-filter report-month-filter" aria-label="Report period" aria-busy={pending}>
      <div className="report-month-controls">
        <label>
          <span>Check-in month</span>
          <select aria-label="Report month" value={initialMonth} disabled={pending} onChange={(event) => {
            const month = event.target.value;
            startTransition(() => router.push(`/reports?month=${month}`));
          }}>
            {!initialMonth && <option value="" disabled>Custom date range</option>}
            <option value="all">All dates</option>
            {months.map((month) => <option key={month} value={month}>{reportMonthLabel(month)}</option>)}
          </select>
        </label>
        <Link className="button button-secondary report-month-arrow" href={`/reports?month=${previousMonth}`} prefetch={false} aria-label={`Previous month: ${reportMonthLabel(previousMonth)}`}><ChevronLeft size={18} /></Link>
        <Link className="button button-secondary report-month-arrow" href={`/reports?month=${nextMonth}`} prefetch={false} aria-label={`Next month: ${reportMonthLabel(nextMonth)}`}><ChevronRight size={18} /></Link>
        <Link className={`button button-secondary report-all-button${showingAll ? " is-active" : ""}`} href="/reports?month=all" prefetch={false} aria-current={showingAll ? "page" : undefined}>All dates</Link>
      </div>
      <details className="report-custom-range" open={!initialMonth}>
        <summary>Custom date range</summary>
        <form method="get" action="/reports">
      <div className="report-filter-fields">
        <label>
          <span>From</span>
          <span className={`report-date-control${from ? " has-value" : ""}`}>
            <span className="report-date-value" aria-hidden="true">{displayDate(from)}</span>
            <CalendarDays size={17} aria-hidden="true" />
            <input
              type="date"
              name="from"
              value={from}
              required
              onInput={(event) => setFrom(event.currentTarget.value)}
              aria-label="Report start date"
            />
          </span>
        </label>
        <label>
          <span>To</span>
          <span className={`report-date-control${to ? " has-value" : ""}`}>
            <span className="report-date-value" aria-hidden="true">{displayDate(to)}</span>
            <CalendarDays size={17} aria-hidden="true" />
            <input
              type="date"
              name="to"
              value={to}
              min={from || undefined}
              required
              onInput={(event) => setTo(event.currentTarget.value)}
              aria-label="Report end date"
            />
          </span>
        </label>
        <button className="button button-primary report-apply-button" type="submit">
          <Filter size={16} /> Apply period
        </button>
      </div>
        </form>
      </details>
      <span className="report-filter-summary">{summary}</span>
    </section>
  );
}
