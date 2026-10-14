export type ReportSearch = { month?: string; from?: string; to?: string };

export function isReportMonth(value?: string) {
  return Boolean(value && /^\d{4}-(0[1-9]|1[0-2])$/.test(value));
}

export function isReportDate(value?: string) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function shiftReportMonth(month: string, offset: number) {
  const date = new Date(`${month}-01T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + offset);
  return date.toISOString().slice(0, 7);
}

export function reportMonthLabel(month: string) {
  return new Intl.DateTimeFormat("en", { month: "long", year: "numeric", timeZone: "UTC" })
    .format(new Date(`${month}-01T00:00:00Z`));
}

export function resolveReportPeriod(params: ReportSearch, currentMonth: string) {
  if (params.month === "all") return { mode: "all" as const, month: "all", from: "", to: "" };
  const customFrom = isReportDate(params.from) ? params.from! : "";
  const customTo = isReportDate(params.to) ? params.to! : "";
  if (!params.month && (customFrom || customTo) && (!customFrom || !customTo || customFrom <= customTo)) {
    return { mode: "custom" as const, month: "", from: customFrom, to: customTo };
  }
  const month = isReportMonth(params.month) ? params.month! : currentMonth;
  const end = new Date(`${shiftReportMonth(month, 1)}-01T00:00:00Z`);
  end.setUTCDate(0);
  return { mode: "month" as const, month, from: `${month}-01`, to: end.toISOString().slice(0, 10) };
}
