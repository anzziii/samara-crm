"use client";

import { useState } from "react";
import Link from "next/link";
import { CalendarDays, Filter } from "lucide-react";

type ReportPeriodFilterProps = {
  initialFrom: string;
  initialTo: string;
  summary: string;
};

function displayDate(value: string) {
  if (!value) return "Select date";

  const [year, month, day] = value.split("-");
  return `${day}/${month}/${year}`;
}

export function ReportPeriodFilter({ initialFrom, initialTo, summary }: ReportPeriodFilterProps) {
  const [from, setFrom] = useState(initialFrom);
  const [to, setTo] = useState(initialTo);
  const showingAll = !initialFrom && !initialTo;

  return (
    <form className="panel report-filter" method="get">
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
              onChange={(event) => setFrom(event.currentTarget.value)}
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
              required
              onChange={(event) => setTo(event.currentTarget.value)}
              aria-label="Report end date"
            />
          </span>
        </label>
        <button className="button button-primary report-apply-button" type="submit">
          <Filter size={16} /> Apply period
        </button>
        <Link
          className={`button button-secondary report-all-button${showingAll ? " is-active" : ""}`}
          href="/reports"
          aria-current={showingAll ? "page" : undefined}
        >
          All dates
        </Link>
      </div>
      <span className="report-filter-summary">{summary}</span>
    </form>
  );
}
