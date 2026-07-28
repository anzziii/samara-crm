"use client";

import { useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { CheckCircle2, FileDown, LoaderCircle, X } from "lucide-react";
import { ConfirmationFileActions } from "@/components/ConfirmationFileActions";
import { requestBookingConfirmation, type ConfirmationResult } from "@/lib/confirmation-client";

export function BookingConfirmationIcon({
  bookingId,
  bookingReference,
}: {
  bookingId: string;
  bookingReference: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [confirmation, setConfirmation] = useState<ConfirmationResult | null>(null);
  const [error, setError] = useState("");

  async function generateConfirmation() {
    setBusy(true);
    setError("");
    setConfirmation(null);
    try {
      const result = await requestBookingConfirmation(bookingId, { force: true });
      setConfirmation(result);
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Confirmation generation failed. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  const label = `Regenerate booking confirmation for ${bookingReference}`;
  const isClient = useSyncExternalStore(subscribe, () => true, () => false);
  const closeModal = () => {
    setConfirmation(null);
    setError("");
  };

  const modal = (confirmation || error) ? (
    <div className="modal-backdrop confirmation-file-backdrop" role="presentation" onMouseDown={closeModal}>
      <section
        className="modal-card confirmation-file-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={`confirmation-${bookingId}`}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <button className="modal-close" type="button" onClick={closeModal} aria-label="Close">
          <X size={20} />
        </button>
        <div className="modal-icon modal-icon-success"><CheckCircle2 size={25} /></div>
        <p className="eyebrow">Booking confirmation</p>
        <h2 id={`confirmation-${bookingId}`}>
          {confirmation ? `${bookingReference} PDF is ready` : "Confirmation could not be generated"}
        </h2>
        {error && <div className="notice notice-error" role="alert">{error}</div>}
        {confirmation && (
          <ConfirmationFileActions
            key={confirmation.url}
            confirmation={confirmation}
            onMessage={(message, isError) => isError && setError(message)}
          />
        )}
        <div className="modal-actions">
          <button className="button button-quiet" type="button" onClick={closeModal}>
            Done
          </button>
        </div>
      </section>
    </div>
  ) : null;

  return (
    <>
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
      {isClient && modal ? createPortal(modal, document.body) : null}
    </>
  );
}

function subscribe() {
  return () => {};
}
