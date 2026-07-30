"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { CheckCircle2, ExternalLink, FileDown, LoaderCircle, X } from "lucide-react";
import { ConfirmationFileActions } from "@/components/ConfirmationFileActions";
import { requestBookingConfirmation, type ConfirmationResult } from "@/lib/confirmation-client";

type BookingConfirmationDialogProps = {
  booking: { id: string; reference: string };
  onClose: () => void;
};

export function BookingConfirmationDialog({ booking, onClose }: BookingConfirmationDialogProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmation, setConfirmation] = useState<ConfirmationResult | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const isClient = useSyncExternalStore(subscribe, () => true, () => false);

  useEffect(() => {
    const scrollY = window.scrollY;
    const body = document.body;
    const root = document.documentElement;
    const previousBody = {
      overflow: body.style.overflow,
      position: body.style.position,
      top: body.style.top,
      width: body.style.width,
    };
    const previousRootOverflow = root.style.overflow;

    body.style.overflow = "hidden";
    body.style.position = "fixed";
    body.style.top = `-${scrollY}px`;
    body.style.width = "100%";
    root.style.overflow = "hidden";
    closeButtonRef.current?.focus();

    return () => {
      body.style.overflow = previousBody.overflow;
      body.style.position = previousBody.position;
      body.style.top = previousBody.top;
      body.style.width = previousBody.width;
      root.style.overflow = previousRootOverflow;
      window.scrollTo({ top: scrollY, left: 0, behavior: "instant" });
    };
  }, []);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !busy) onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [busy, onClose]);

  async function generate() {
    setBusy(true);
    setError("");
    try {
      const result = await requestBookingConfirmation(booking.id);
      setConfirmation(result);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Confirmation generation failed. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  const dialog = (
    <div
      className="modal-backdrop confirmation-modal-backdrop"
      role="presentation"
      onMouseDown={() => { if (!busy) onClose(); }}
    >
      <section
        className="modal-card confirmation-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirmation-dialog-title"
        aria-describedby="confirmation-dialog-description"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <button
          ref={closeButtonRef}
          className="modal-close"
          type="button"
          onClick={onClose}
          disabled={busy}
          aria-label="Close"
        >
          <X size={20} />
        </button>
        <div className="modal-icon modal-icon-success"><CheckCircle2 size={25} /></div>
        <p className="eyebrow">Booking saved</p>
        <h2 id="confirmation-dialog-title">{booking.reference} is confirmed</h2>
        <p className="muted" id="confirmation-dialog-description">
          The entry form is clear and ready for the next booking. Generate the official guest PDF now,
          or reopen this booking at any time to issue it later.
        </p>

        {error && <div className="notice notice-error" role="alert">{error}</div>}
        {confirmation && (
          <div className="notice notice-success" role="status">
            <CheckCircle2 size={18} />
            <div>
              <strong>Confirmation version {confirmation.version} is ready.</strong>
              <ConfirmationFileActions
                key={confirmation.url}
                confirmation={confirmation}
                onMessage={(message, isError) => isError ? setError(message) : undefined}
              />
            </div>
          </div>
        )}

        <div className="modal-actions">
          <button className="button button-primary" type="button" onClick={generate} disabled={busy}>
            {busy ? <LoaderCircle className="spin" size={18} /> : <FileDown size={18} />}
            {busy ? "Preparing PDF…" : confirmation ? "Generate a new version" : "Generate confirmation"}
          </button>
          <Link className="button button-secondary" href={`/bookings/${booking.id}`}>
            <ExternalLink size={17} /> Open saved booking
          </Link>
          <button className="button button-quiet" type="button" onClick={onClose} disabled={busy}>
            Continue with next booking
          </button>
        </div>
      </section>
    </div>
  );

  return isClient ? createPortal(dialog, document.body) : null;
}

function subscribe() {
  return () => {};
}
