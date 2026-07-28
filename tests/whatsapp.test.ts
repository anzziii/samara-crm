import assert from "node:assert/strict";
import test from "node:test";
import { createWhatsAppBookingUrl } from "../lib/whatsapp.ts";

const booking = {
  reference: "SAM-000123",
  guestName: "Aisha Khan",
  phone: "98765 43210",
  status: "confirmed",
  checkinDate: "2026-08-02",
  checkoutDate: "2026-08-04",
  nights: 2,
  guests: 3,
  units: "1BH × 1 (1 room)",
  totalAmount: 12500,
};

test("creates a WhatsApp click-to-chat link with an India phone number", () => {
  const url = createWhatsAppBookingUrl(booking);

  assert.ok(url?.startsWith("https://wa.me/919876543210?text="));
  const message = new URL(url as string).searchParams.get("text");
  assert.match(message ?? "", /SAM-000123/);
  assert.match(message ?? "", /Booking total: ₹ 12,500/);
});

test("does not create a link for an invalid phone number", () => {
  assert.equal(createWhatsAppBookingUrl({ ...booking, phone: "123" }), null);
});
