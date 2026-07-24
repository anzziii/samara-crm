"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { FileDown, LoaderCircle } from "lucide-react";
import {
  openPreparingConfirmationWindow,
  requestBookingConfirmation,
} from "@/lib/confirmation-client";

export function BookingConfirmationIcon({
  bookingId,
  bookingReference,
}: {
  bookingId: string;
  bookingReference: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function generateConfirmation() {
    const popup = openPreparingConfirmationWindow();
    setBusy(true);
    try {
      const result = await requestBookingConfirmation(bookingId);
      if (popup && !popup.closed) popup.location.replace(result.url);
      else window.location.assign(result.url);
      router.refresh();
    } catch (caught) {
      popup?.close();
      window.alert(caught instanceof Error ? caught.message : "Confirmation generation failed. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  const label = `Regenerate booking confirmation for ${bookingReference}`;

  return (
    <button
      type="button"
      className="booking-confirmation-icon"
      onClick={generateConfirmation}
      disabled={busy}
      aria-label={label}
      title={label}
    >
      {busy ? <LoaderCircle className="spin" size={16} /> : <FileDown size={16} />}
    </button>
  );
}
