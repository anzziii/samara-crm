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
