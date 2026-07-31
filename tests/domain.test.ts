import assert from "node:assert/strict";
import test from "node:test";
import {
  bookingReference,
  CALENDAR_BOOKING_STATUSES,
  calculatePrice,
  commissionStatus,
  dateInTimeZone,
  dailyCategoryTag,
  formatUnitSummary,
  formatUnitSummaryWithRooms,
  hasCategoryMix,
  nightsBetween,
  latestReversibleGuestPayment,
  paymentBalance,
  paymentDirectionLabel,
  reverseRate,
  staysOverlap,
} from "../lib/domain.ts";
import { formatDisplayDate, maskDisplayDate, parseDisplayDate } from "../lib/date-input.ts";
import { confirmationPdfFilename, formatPdfAccommodation, formatPdfMoney } from "../lib/pdf.ts";
import {
  isRetryableWhatsAppHttpStatus,
  isWhatsAppPreArrivalEligible,
  normalizeWhatsAppPhone,
  selectWhatsAppConfirmationTemplate,
  WHATSAPP_TEMPLATE_NAMES,
  whatsappRetryDelayMinutes,
} from "../lib/whatsapp.ts";
import {
  whatsappBudgetPercent,
  whatsappBudgetState,
} from "../lib/whatsapp-budget.ts";

test("checkout is exclusive for overlap checks", () => {
  assert.equal(staysOverlap("2026-08-01", "2026-08-03", "2026-08-03", "2026-08-05"), false);
  assert.equal(staysOverlap("2026-08-01", "2026-08-04", "2026-08-03", "2026-08-05"), true);
});

test("nights are derived from dates", () => {
  assert.equal(nightsBetween("2026-08-01", "2026-08-04"), 3);
});

test("current calendar date follows the resort timezone", () => {
  assert.equal(dateInTimeZone(new Date("2026-07-24T19:00:00Z")), "2026-07-25");
});

test("calendar history keeps completed stays but excludes cancellations", () => {
  assert.equal(CALENDAR_BOOKING_STATUSES.includes("checked_out"), true);
  assert.equal(CALENDAR_BOOKING_STATUSES.includes("cancelled" as never), false);
});

test("daily type catches family and bachelors mixing", () => {
  assert.equal(dailyCategoryTag(["family", "couple"]), "Family");
  assert.equal(dailyCategoryTag(["bachelors"]), "Bachelors");
  assert.equal(dailyCategoryTag(["family", "bachelors"]), "Mixed");
  assert.equal(hasCategoryMix("bachelors", ["family"]), true);
  assert.equal(hasCategoryMix("couple", ["corporate"]), false);
});

test("unit summary recognizes full-property selection", () => {
  assert.equal(formatUnitSummary(["1BH-1", "1BH-2", "1BH-3", "2BH-1", "2BH-2"]), "Full Property");
  assert.equal(formatUnitSummary(["1BH-1", "1BH-2", "2BH-1"]), "1BH × 2, 2BH × 1");
  assert.equal(formatUnitSummaryWithRooms(["2BH-1", "2BH-2"]), "2BH × 2 (4 rooms)");
  assert.equal(formatUnitSummaryWithRooms([]), "—");
  assert.equal(
    formatUnitSummaryWithRooms(["1BH-1", "1BH-2", "1BH-3", "2BH-1", "2BH-2"]),
    "Full Property (7 rooms)",
  );
});

test("PDF accommodation summary includes inventory and physical room counts", () => {
  assert.equal(formatPdfAccommodation(["2BH-1", "2BH-2"]), "2BHK x 2 (4 rooms)");
  assert.equal(formatPdfAccommodation(["1BH-1"]), "1BHK x 1 (1 room)");
  assert.equal(
    formatPdfAccommodation(["1BH-1", "1BH-2", "1BH-3", "2BH-1", "2BH-2"]),
    "Full property (7 rooms)",
  );
});

test("booking dates display and parse as DD/MM/YYYY", () => {
  assert.equal(formatDisplayDate("2026-07-24"), "24/07/2026");
  assert.equal(maskDisplayDate("24072026"), "24/07/2026");
  assert.equal(parseDisplayDate("24/07/2026"), "2026-07-24");
  assert.equal(parseDisplayDate("31/02/2026"), null);
});

test("WhatsApp numbers normalize Indian local numbers without breaking international input", () => {
  assert.equal(normalizeWhatsAppPhone("98475 35820"), "919847535820");
  assert.equal(normalizeWhatsAppPhone("+971 50 123 4567"), "971501234567");
  assert.equal(normalizeWhatsAppPhone("00971 50 123 4567"), "971501234567");
  assert.throws(() => normalizeWhatsAppPhone("1234"), /valid WhatsApp number/);
});

test("WhatsApp retries only temporary transport failures with bounded backoff", () => {
  assert.equal(isRetryableWhatsAppHttpStatus(429), true);
  assert.equal(isRetryableWhatsAppHttpStatus(503), true);
  assert.equal(isRetryableWhatsAppHttpStatus(400), false);
  assert.equal(whatsappRetryDelayMinutes(1), 5);
  assert.equal(whatsappRetryDelayMinutes(4), 40);
  assert.equal(whatsappRetryDelayMinutes(8), 60);
});

test("WhatsApp pre-arrival reminders require two calendar days of lead time", () => {
  assert.equal(
    isWhatsAppPreArrivalEligible("2026-08-01T10:00:00+05:30", "2026-08-03"),
    true,
  );
  assert.equal(
    isWhatsAppPreArrivalEligible("2026-08-02T10:00:00+05:30", "2026-08-03"),
    false,
  );
  assert.equal(
    isWhatsAppPreArrivalEligible("2026-08-03T08:00:00+05:30", "2026-08-03"),
    false,
  );
  assert.equal(
    isWhatsAppPreArrivalEligible("2026-08-01T20:30:00Z", "2026-08-03"),
    false,
  );
});

test("WhatsApp confirmations route late bookings to caretaker support", () => {
  assert.equal(
    selectWhatsAppConfirmationTemplate({
      createdAt: "2026-08-01T10:00:00+05:30",
      checkinDate: "2026-08-03",
      regularTemplate: "call_samara",
      lateTemplate: "contact_caretaker",
    }),
    "call_samara",
  );
  assert.equal(
    selectWhatsAppConfirmationTemplate({
      createdAt: "2026-08-02T10:00:00+05:30",
      checkinDate: "2026-08-03",
      regularTemplate: "call_samara",
      lateTemplate: "contact_caretaker",
    }),
    "contact_caretaker",
  );
  assert.equal(
    selectWhatsAppConfirmationTemplate({
      createdAt: "2026-08-03T08:00:00+05:30",
      checkinDate: "2026-08-03",
      regularTemplate: "call_samara",
      lateTemplate: "contact_caretaker",
    }),
    "contact_caretaker",
  );
});

test("WhatsApp production template names use the approved v2 rollout", () => {
  assert.deepEqual(WHATSAPP_TEMPLATE_NAMES, {
    confirmation: "samara_booking_confirmation_v2",
    lateConfirmation: "samara_booking_confirmation_v3",
    preArrival: "samara_pre_arrival_reminder_v2",
  });
});

test("WhatsApp budget warns and pauses before the hard limit is exceeded", () => {
  assert.equal(
    whatsappBudgetState({ used: 99.9, warningLimit: 100, pauseLimit: 200 }),
    "normal",
  );
  assert.equal(
    whatsappBudgetState({ used: 100, warningLimit: 100, pauseLimit: 200 }),
    "warning",
  );
  assert.equal(
    whatsappBudgetState({ used: 199.9, warningLimit: 100, pauseLimit: 200 }),
    "paused",
  );
  assert.equal(whatsappBudgetPercent(50, 200), 25);
  assert.equal(whatsappBudgetPercent(250, 200), 100);
});

test("forward and reverse pricing remain consistent", () => {
  const total = calculatePrice({ type: "per_room", rate: 4500, roomCount: 2, guests: 6, nights: 3 });
  assert.equal(total, 27000);
  assert.equal(reverseRate({ type: "per_room", total, roomCount: 2, guests: 6, nights: 3 }), 4500);
  assert.equal(calculatePrice({ type: "per_person", rate: 1500, roomCount: 1, guests: 4, nights: 2 }), 12000);
});

test("payments, refunds and discounts all reduce the guest balance", () => {
  assert.deepEqual(
    paymentBalance(30000, [
      { amount: 10000, direction: "payment" },
      { amount: 2000, direction: "refund" },
      { amount: 500, direction: "adjustment" },
    ]),
    { received: 10000, collected: 8000, reversed: 0, refunded: 2000, discounted: 500, payable: 27500, balance: 17500 },
  );
  assert.equal(paymentBalance(12000, [{ amount: 12000, direction: "payment" }, { amount: 2000, direction: "refund" }]).balance, 0);
  assert.equal(paymentDirectionLabel("adjustment"), "Discount");
});

test("reversing a received payment restores the guest balance", () => {
  assert.deepEqual(
    paymentBalance(12000, [
      { amount: 5000, direction: "payment" },
      { amount: 5000, direction: "reversal" },
    ]),
    { received: 0, collected: 0, reversed: 5000, refunded: 0, discounted: 0, payable: 12000, balance: 12000 },
  );
  assert.equal(paymentDirectionLabel("reversal"), "Payment reversal");
});

test("only the latest unreversed payment receipt is offered for undo", () => {
  const transactions = [
    { id: "first", amount: 2000, direction: "payment", paid_at: "2026-07-25T08:00:00Z", reference: null },
    { id: "second", amount: 3000, direction: "payment", paid_at: "2026-07-25T09:00:00Z", reference: null },
    { id: "undo-second", amount: 3000, direction: "reversal", paid_at: "2026-07-25T09:05:00Z", reference: "second" },
  ];
  assert.equal(latestReversibleGuestPayment(transactions)?.id, "first");
});

test("commission and reference labels are deterministic", () => {
  assert.equal(commissionStatus(0, 0), "Not applicable");
  assert.equal(commissionStatus(3000, 0), "Unpaid");
  assert.equal(commissionStatus(3000, 1000), "Partial");
  assert.equal(commissionStatus(3000, 3000), "Paid");
  assert.equal(bookingReference(42), "SAM-000042");
});

test("PDF money labels stay compatible with the built-in PDF fonts", () => {
  assert.equal(formatPdfMoney(12000), "INR 12,000");
  assert.equal(formatPdfMoney(0), "INR 0");
  assert.equal(formatPdfMoney(12000).includes("₹"), false);
});

test("confirmation filenames are clean and shareable", () => {
  assert.equal(
    confirmationPdfFilename("SAM-000007", "Zainul Abid C P"),
    "SAM-000007-Zainul-Abid-C-P.pdf",
  );
  assert.equal(confirmationPdfFilename("SAM-000008", "José / Amal"), "SAM-000008-Jose-Amal.pdf");
});
