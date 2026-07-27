export const UNIT_CODES = ["1BH-1", "1BH-2", "1BH-3", "2BH-1", "2BH-2"] as const;
export const CALENDAR_BOOKING_STATUSES = ["confirmed", "blocked", "checked_in", "checked_out"] as const;
export const LIVE_AVAILABILITY_STATUSES = ["confirmed", "blocked", "checked_in"] as const;

export type UnitCode = (typeof UNIT_CODES)[number];
export type BookingCategory = "family" | "bachelors" | "couple" | "group" | "corporate";
export type PricingType = "per_room" | "per_person" | "custom";
export type PaymentDirection = "payment" | "refund" | "adjustment" | "reversal";

export function formatINR(value: number | string | null | undefined) {
  const amount = Number(value ?? 0);
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: Number.isInteger(amount) ? 0 : 2,
  })
    .format(Number.isFinite(amount) ? amount : 0)
    .replace("₹", "₹ ");
}

export function formatDate(value: string | Date | null | undefined) {
  if (!value) return "—";
  const date =
    typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)
      ? new Date(`${value}T00:00:00+05:30`)
      : new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  }).format(date);
}

export function formatDateTime(value: string | Date | null | undefined) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
    timeZone: "Asia/Kolkata",
  }).format(date);
}

export function toISODate(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function dateInTimeZone(date = new Date(), timeZone = "Asia/Kolkata") {
  const parts = new Intl.DateTimeFormat("en", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone,
  }).formatToParts(date);
  const value = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${value.year}-${value.month}-${value.day}`;
}

export function addDays(isoDate: string, days: number) {
  const date = new Date(`${isoDate}T12:00:00`);
  date.setDate(date.getDate() + days);
  return toISODate(date);
}

export function nightsBetween(checkin: string, checkout: string) {
  const start = new Date(`${checkin}T00:00:00Z`).getTime();
  const end = new Date(`${checkout}T00:00:00Z`).getTime();
  return Math.round((end - start) / 86_400_000);
}

export function staysOverlap(
  firstCheckin: string,
  firstCheckout: string,
  secondCheckin: string,
  secondCheckout: string,
) {
  return firstCheckin < secondCheckout && firstCheckout > secondCheckin;
}

export function isFamilyType(category: BookingCategory) {
  return category !== "bachelors";
}

export function dailyCategoryTag(categories: BookingCategory[]) {
  if (!categories.length) return null;
  const hasBachelors = categories.includes("bachelors");
  const hasFamily = categories.some(isFamilyType);
  if (hasBachelors && hasFamily) return "Mixed";
  return hasBachelors ? "Bachelors" : "Family";
}

export function hasCategoryMix(incoming: BookingCategory, existing: BookingCategory[]) {
  return existing.some((category) => isFamilyType(category) !== isFamilyType(incoming));
}

export function formatUnitSummary(units: string[]) {
  const unique = [...new Set(units)];
  if (UNIT_CODES.every((code) => unique.includes(code))) return "Full Property";
  const oneBedroom = unique.filter((unit) => unit.startsWith("1BH")).length;
  const twoBedroom = unique.filter((unit) => unit.startsWith("2BH")).length;
  return [
    oneBedroom ? `1BH × ${oneBedroom}` : "",
    twoBedroom ? `2BH × ${twoBedroom}` : "",
  ]
    .filter(Boolean)
    .join(", ");
}

export function formatUnitSummaryWithRooms(units: string[]) {
  const unique = [...new Set(units)];
  const roomCount = unique.reduce(
    (sum, unit) => sum + (unit.startsWith("2BH") ? 2 : unit.startsWith("1BH") ? 1 : 0),
    0,
  );
  if (!roomCount) return "—";
  const roomLabel = `${roomCount} room${roomCount === 1 ? "" : "s"}`;
  return `${formatUnitSummary(unique)} (${roomLabel})`;
}

export function calculatePrice(input: {
  type: PricingType;
  rate: number;
  roomCount: number;
  guests: number;
  nights: number;
  customTotal?: number;
}) {
  if (input.type === "custom") return Math.max(0, input.customTotal ?? 0);
  const multiplier = input.type === "per_room" ? input.roomCount : input.guests;
  return Math.max(0, input.rate * multiplier * input.nights);
}

export function reverseRate(input: {
  type: PricingType;
  total: number;
  roomCount: number;
  guests: number;
  nights: number;
}) {
  if (input.type === "custom") return null;
  const multiplier = input.type === "per_room" ? input.roomCount : input.guests;
  if (multiplier <= 0 || input.nights <= 0) return 0;
  return Math.round((input.total / (multiplier * input.nights)) * 100) / 100;
}

export function paymentBalance(
  total: number,
  transactions: Array<{ amount: number | string; direction: string }>,
) {
  const grossReceived = transactions.reduce(
    (sum, transaction) => sum + (transaction.direction === "payment" ? Number(transaction.amount) : 0),
    0,
  );
  const reversed = transactions.reduce(
    (sum, transaction) => sum + (transaction.direction === "reversal" ? Number(transaction.amount) : 0),
    0,
  );
  const refunded = transactions.reduce(
    (sum, transaction) => sum + (transaction.direction === "refund" ? Number(transaction.amount) : 0),
    0,
  );
  const discounted = transactions.reduce(
    (sum, transaction) => sum + (transaction.direction === "adjustment" ? Number(transaction.amount) : 0),
    0,
  );
  const received = Math.max(0, grossReceived - reversed);
  return {
    received,
    collected: Math.max(0, received - refunded),
    reversed,
    refunded,
    discounted,
    payable: Math.max(0, total - refunded - discounted),
    balance: Math.max(0, total - received - refunded - discounted),
  };
}

export function paymentDirectionLabel(direction: string) {
  if (direction === "adjustment") return "Discount";
  if (direction === "refund") return "Refund";
  if (direction === "reversal") return "Payment reversal";
  return "Payment";
}

export function latestReversibleGuestPayment<
  T extends {
    id: string;
    amount: number | string;
    direction: string;
    reference?: string | null;
    paid_at?: string | null;
    created_at?: string | null;
  },
>(transactions: T[]) {
  const reversedPaymentIds = new Set(
    transactions
      .filter((transaction) => transaction.direction === "reversal" && transaction.reference)
      .map((transaction) => transaction.reference as string),
  );

  return transactions
    .filter(
      (transaction) =>
        transaction.direction === "payment" && !reversedPaymentIds.has(transaction.id),
    )
    .sort((first, second) => {
      const firstTime = first.paid_at ?? first.created_at ?? "";
      const secondTime = second.paid_at ?? second.created_at ?? "";
      return secondTime.localeCompare(firstTime);
    })[0] ?? null;
}

export function commissionStatus(fixed: number, paid: number) {
  if (fixed <= 0) return "Not applicable";
  if (paid >= fixed) return "Paid";
  if (paid > 0) return "Partial";
  return "Unpaid";
}

export function bookingReference(sequence: number) {
  return `SAM-${String(sequence).padStart(6, "0")}`;
}
