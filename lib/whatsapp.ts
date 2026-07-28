import { formatDate, formatINR } from "./domain.ts";

export type WhatsAppBooking = {
  reference: string;
  guestName: string;
  phone: string;
  status: string;
  checkinDate: string;
  checkoutDate: string;
  nights: number;
  guests: number;
  units: string;
  totalAmount: number;
};

export function createWhatsAppBookingUrl(booking: WhatsAppBooking) {
  const phone = whatsappPhoneNumber(booking.phone);
  if (!phone) return null;

  return `https://wa.me/${phone}?text=${encodeURIComponent(bookingMessage(booking))}`;
}

function whatsappPhoneNumber(value: string) {
  let phone = value.replace(/\D/g, "");
  if (phone.startsWith("00")) phone = phone.slice(2);
  // Samara's guest phone field is India-based; make locally entered 10-digit numbers usable.
  if (phone.length === 10) phone = `91${phone}`;
  return phone.length >= 8 ? phone : null;
}

function bookingMessage(booking: WhatsAppBooking) {
  const statusLine = booking.status === "blocked" ? "is currently on hold" : "is confirmed";
  const guestLabel = `${booking.guests} guest${booking.guests === 1 ? "" : "s"}`;
  const nightLabel = `${booking.nights} night${booking.nights === 1 ? "" : "s"}`;

  return [
    `Hello ${booking.guestName},`,
    "",
    `Your booking at Samara ${statusLine}.`,
    "",
    `Booking reference: ${booking.reference}`,
    `Check-in: ${formatDate(booking.checkinDate)} · from 2:00 PM`,
    `Check-out: ${formatDate(booking.checkoutDate)} · by 11:00 AM`,
    `Stay: ${nightLabel}`,
    `Guests: ${guestLabel}`,
    `Accommodation: ${booking.units}`,
    `Booking total: ${formatINR(booking.totalAmount)}`,
    "",
    "We look forward to welcoming you!",
  ].join("\n");
}
