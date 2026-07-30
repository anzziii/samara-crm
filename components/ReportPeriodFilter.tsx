"use client";

import { useState } from "react";
import Link from "next/link";
import { CalendarDays, Filter } from "lucide-react";

type ReportPeriodFilterProps = {
  initialFrom: string;
  initialTo: string;
  summary: string;
};

export function ReportPeriodFilter({ initialFrom, initialTo, summary }: ReportPeriodFilterProps) {
  const [from, setFrom] = useState(initialFrom);
  const [to, setTo] = useState(initialTo);
  const showingAll = !initialFrom && !initialTo;

  return (
    <form className="panel report-filter" method="get">
      <div className="report-filter-fields">
        <label>
          <span>From</span>
          <span className={`report-date-control${from ? "" : " is-empty"}`}>
            <input
              type="date"
              name="from"
              value={from}
              required
              onInput={(event) => setFrom(event.currentTarget.value)}
              aria-label="Report start date"
            />
            {!from && <span className="report-date-placeholder" aria-hidden="true">Select date</span>}
            <CalendarDays size={17} aria-hidden="true" />
          </span>
        </label>
        <label>
          <span>To</span>
          <span className={`report-date-control${to ? "" : " is-empty"}`}>
            <input
              type="date"
              name="to"
              value={to}
              required
              onInput={(event) => setTo(event.currentTarget.value)}
              aria-label="Report end date"
            />
            {!to && <span className="report-date-placeholder" aria-hidden="true">Select date</span>}
            <CalendarDays size={17} aria-hidden="true" />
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
