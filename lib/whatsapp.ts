export type WhatsAppMessageKind = "confirmation" | "pre_arrival";
export type WhatsAppDeliveryStatus =
  | "pending"
  | "processing"
  | "retry"
  | "budget_paused"
  | "sent"
  | "delivered"
  | "read"
  | "failed"
  | "skipped";

export const WHATSAPP_TEMPLATE_NAMES = {
  confirmation: "samara_booking_confirmation_v2",
  lateConfirmation: "samara_booking_confirmation_v3",
  preArrival: "samara_pre_arrival_reminder_v2",
} as const;

export function normalizeWhatsAppPhone(value: string, defaultCountryCode = "91") {
  const trimmed = value.trim();
  const hadInternationalPrefix = trimmed.startsWith("+") || trimmed.startsWith("00");
  let digits = trimmed.replace(/\D/g, "");

  if (digits.startsWith("00")) digits = digits.slice(2);
  if (!hadInternationalPrefix && digits.length === 10) digits = `${defaultCountryCode}${digits}`;
  if (!hadInternationalPrefix && digits.length === 11 && digits.startsWith("0")) {
    digits = `${defaultCountryCode}${digits.slice(1)}`;
  }

  if (!/^\d{8,15}$/.test(digits)) {
    throw new Error("Enter a valid WhatsApp number with its country code.");
  }
  return digits;
}

export function whatsappStatusLabel(status: WhatsAppDeliveryStatus) {
  if (status === "processing") return "Sending";
  if (status === "retry") return "Retry scheduled";
  if (status === "budget_paused") return "Paused by spend limit";
  if (status === "sent") return "Sent to WhatsApp";
  if (status === "delivered") return "Delivered";
  if (status === "read") return "Read";
  if (status === "failed") return "Delivery failed";
  if (status === "skipped") return "Not sent";
  return "Waiting to send";
}

export function whatsappKindLabel(kind: WhatsAppMessageKind) {
  return kind === "confirmation" ? "Confirmation PDF" : "Pre-arrival reminder";
}

export function isFinalWhatsAppStatus(status: WhatsAppDeliveryStatus) {
  return ["delivered", "read", "skipped"].includes(status);
}

export function isRetryableWhatsAppHttpStatus(status: number) {
  return status === 408 || status === 409 || status === 429 || status >= 500;
}

export function whatsappRetryDelayMinutes(attemptCount: number) {
  return Math.min(60, 5 * 2 ** Math.max(0, attemptCount - 1));
}

export function isWhatsAppPreArrivalEligible(
  createdAt: string,
  checkinDate: string,
  timeZone = "Asia/Kolkata",
) {
  const created = new Date(createdAt);
  if (Number.isNaN(created.getTime()) || !/^\d{4}-\d{2}-\d{2}$/.test(checkinDate)) {
    return false;
  }

  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(created);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  const bookingDate = `${values.year}-${values.month}-${values.day}`;
  const toDayNumber = (value: string) => {
    const [year, month, day] = value.split("-").map(Number);
    return Date.UTC(year, month - 1, day) / 86_400_000;
  };

  return toDayNumber(checkinDate) - toDayNumber(bookingDate) >= 2;
}

export function selectWhatsAppConfirmationTemplate(options: {
  createdAt: string;
  checkinDate: string;
  regularTemplate: string;
  lateTemplate: string;
}) {
  return isWhatsAppPreArrivalEligible(options.createdAt, options.checkinDate)
    ? options.regularTemplate
    : options.lateTemplate;
}
