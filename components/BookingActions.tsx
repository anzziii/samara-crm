"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Banknote, CheckCircle2, ChevronDown, FileDown, LoaderCircle, MessageCircle, MoreHorizontal, RotateCcw, Share2, Trash2, X, XCircle } from "lucide-react";
import { getBrowserSupabase } from "@/lib/supabase/client";
import { ConfirmationFileActions } from "@/components/ConfirmationFileActions";
import { requestBookingConfirmation, type ConfirmationResult } from "@/lib/confirmation-client";
import { formatINR } from "@/lib/domain";
import { createWhatsAppBookingUrl } from "@/lib/whatsapp";

type BookingActionsProps = {
  bookingId: string;
  bookingReference: string;
  guestName: string;
  guestPhone: string;
  status: string;
  checkinDate: string;
  checkoutDate: string;
  nights: number;
  guests: number;
  units: string;
  totalAmount: number;
  agentId?: string | null;
  agentName?: string | null;
  guestBalance: number;
  commissionBalance: number;
  reversiblePaymentId?: string | null;
  reversiblePaymentAmount?: number;
  canEdit: boolean;
  canDelete: boolean;
  hasConfirmation?: boolean;
};

const DELETE_CONFIRMATION_WORD = "CONFIRM";

export function BookingActions({
  bookingId,
  bookingReference,
  guestName,
  guestPhone,
  status,
  checkinDate,
  checkoutDate,
  nights,
  guests,
  units,
  totalAmount,
  agentId,
  agentName,
  guestBalance,
  commissionBalance,
  reversiblePaymentId = null,
  reversiblePaymentAmount = 0,
  canEdit,
  canDelete,
  hasConfirmation = false,
}: BookingActionsProps) {
  const router = useRouter();
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [commissionOpen, setCommissionOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteConfirmation, setDeleteConfirmation] = useState("");
  const [confirmation, setConfirmation] = useState<ConfirmationResult | null>(null);
  const [payment, setPayment] = useState({ amount: "", direction: "payment", mode: "upi", note: "" });
  const whatsappUrl = createWhatsAppBookingUrl({
    reference: bookingReference,
    guestName,
    phone: guestPhone,
    status,
    checkinDate,
    checkoutDate,
    nights,
    guests,
    units,
    totalAmount,
  });

  async function changeStatus(nextStatus: string) {
    const supabase = getBrowserSupabase();
    if (!supabase || !canEdit) return;
    let reason: string | null = null;
    if (nextStatus === "cancelled") {
      reason = window.prompt("Cancellation reason (required for the audit history):", "")?.trim() || "Cancelled by staff";
    }
    setBusy(nextStatus);
    setMessage("");
    const { error } = await supabase.rpc("change_booking_status", {
      p_booking_id: bookingId,
      p_new_status: nextStatus,
      p_reason: reason,
    });
    setBusy("");
    if (error) setMessage(error.message);
    else {
      const statusMessage =
        status === "checked_in" && nextStatus === "confirmed"
          ? "Check-in reverted. The booking is confirmed again."
          : status === "checked_out" && nextStatus === "checked_in"
            ? "Check-out reverted. The guest is checked in again."
            : "Status updated.";
      setMessage(statusMessage);
      router.refresh();
    }
  }

  async function recordPayment(isCommission = false) {
    const amount = Number(payment.amount);
    const supabase = getBrowserSupabase();
    if (!supabase || amount <= 0 || !canEdit) {
      setMessage("Enter a valid amount.");
      return;
    }
    setBusy(isCommission ? "commission" : "payment");
    const { data: userData } = await supabase.auth.getUser();
    const table = isCommission ? "commission_payment_transactions" : "guest_payment_transactions";
    const row = isCommission
      ? {
          booking_id: bookingId,
          agent_id: agentId,
          amount,
          payment_mode: payment.mode,
          note: payment.note || null,
          recorded_by: userData.user?.id,
        }
      : {
          booking_id: bookingId,
          amount,
          direction: payment.direction,
          payment_mode: payment.mode,
          note: payment.note || null,
          recorded_by: userData.user?.id,
        };
    const { error } = await supabase.from(table).insert(row);
    setBusy("");
    if (error) setMessage(error.message);
    else {
      setMessage(isCommission ? "Commission payment recorded." : "Guest payment recorded.");
      setPayment({ amount: "", direction: "payment", mode: "upi", note: "" });
      setPaymentOpen(false);
      setCommissionOpen(false);
      router.refresh();
    }
  }

  async function reversePayment() {
    if (!reversiblePaymentId || reversiblePaymentAmount <= 0 || !canEdit) return;
    const confirmed = window.confirm(
      `Undo the last received payment of ${formatINR(reversiblePaymentAmount)}? The guest balance will increase by this amount.`,
    );
    if (!confirmed) return;

    const supabase = getBrowserSupabase();
    if (!supabase) return;
    setBusy("reversal");
    setMessage("");
    const { error } = await supabase.rpc("reverse_guest_payment", {
      p_payment_id: reversiblePaymentId,
      p_note: "Payment receipt reversed from booking",
    });
    setBusy("");
    if (error) {
      setMessage(error.message);
      return;
    }
    setMessage(`${formatINR(reversiblePaymentAmount)} payment receipt reversed. The guest balance has been restored.`);
    router.refresh();
  }

  async function generateConfirmation() {
    setBusy("confirmation");
    setMessage("");
    setConfirmation(null);
    try {
      const result = await requestBookingConfirmation(bookingId);
      setConfirmation(result);
      setMessage(`Confirmation version ${result.version} is ready.`);
      router.refresh();
    } catch (caught) {
      setMessage(caught instanceof Error ? caught.message : "Confirmation generation failed. Please try again.");
    } finally {
      setBusy("");
    }
  }

  async function shareBooking() {
    const url = `${window.location.origin}/bookings/${bookingId}`;
    if (navigator.share) {
      await navigator.share({ title: "Samara booking", url });
    } else {
      await navigator.clipboard.writeText(url);
      setMessage("Booking link copied.");
    }
  }

  async function deleteBooking() {
    if (!canDelete || deleteConfirmation.trim().toUpperCase() !== DELETE_CONFIRMATION_WORD) return;
    setBusy("delete");
    setMessage("");
    try {
      const response = await fetch(`/api/bookings/${bookingId}`, { method: "DELETE" });
      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(payload.error || "Booking deletion failed.");
      router.push("/bookings");
      router.refresh();
    } catch (caught) {
      setBusy("");
      setMessage(caught instanceof Error ? caught.message : "Booking deletion failed.");
      setDeleteOpen(false);
    }
  }

  if (!canEdit) {
    return (
      <div className="form-actions">
        <button className="button button-secondary" onClick={shareBooking}><Share2 size={17} /> Share link</button>
      </div>
    );
  }

  return (
    <div>
      <div className="booking-action-bar">
        {status === "confirmed" && <button className="button button-primary" onClick={() => changeStatus("checked_in")} disabled={Boolean(busy)}><CheckCircle2 size={17} /> Check in</button>}
        {status === "checked_in" && (
          <button className="button button-primary" onClick={() => changeStatus("checked_out")} disabled={Boolean(busy)}><CheckCircle2 size={17} /> Check out</button>
        )}
        {status === "blocked" && <button className="button button-primary" onClick={() => changeStatus("confirmed")} disabled={Boolean(busy)}><CheckCircle2 size={17} /> Confirm block</button>}
        {status === "cancelled" && <button className="button button-primary" onClick={() => changeStatus("confirmed")} disabled={Boolean(busy)}>Restore booking</button>}
        <button className="button button-secondary" onClick={() => { setPaymentOpen(!paymentOpen); setCommissionOpen(false); }}><Banknote size={17} /> Payment</button>
        <button className="button button-secondary" onClick={generateConfirmation} disabled={Boolean(busy)}>
          {busy === "confirmation" ? <LoaderCircle className="spin" size={17} /> : <FileDown size={17} />}
          {busy === "confirmation" ? "Preparing PDF…" : hasConfirmation ? "Regenerate confirmation" : "Generate confirmation"}
        </button>
        {whatsappUrl && !["cancelled", "checked_out"].includes(status) && (
          <a className="button button-secondary" href={whatsappUrl} target="_blank" rel="noreferrer">
            <MessageCircle size={17} /> Send via WhatsApp
          </a>
        )}
        <button className="button button-secondary" onClick={shareBooking}><Share2 size={17} /> Share</button>
        <details className="booking-more">
          <summary className="button button-secondary"><MoreHorizontal size={18} /> More actions <ChevronDown size={15} /></summary>
          <div className="booking-more-menu">
            {status === "checked_in" && <button className="button button-undo" onClick={() => changeStatus("confirmed")} disabled={Boolean(busy)}><RotateCcw size={17} /> Undo check-in</button>}
            {status === "checked_out" && <button className="button button-undo" onClick={() => changeStatus("checked_in")} disabled={Boolean(busy)}><RotateCcw size={17} /> Undo check-out</button>}
            {reversiblePaymentId && (
              <button className="button button-undo" onClick={reversePayment} disabled={Boolean(busy)}>
                {busy === "reversal" ? <LoaderCircle className="spin" size={17} /> : <RotateCcw size={17} />} Undo last payment · {formatINR(reversiblePaymentAmount)}
              </button>
            )}
            {agentId && <button className="button button-secondary" onClick={() => { setCommissionOpen(!commissionOpen); setPaymentOpen(false); }}><Banknote size={17} /> Record commission payment</button>}
            {!["cancelled", "checked_out"].includes(status) && <button className="button button-secondary" onClick={() => changeStatus("cancelled")} disabled={Boolean(busy)}><XCircle size={17} /> Cancel booking</button>}
            {canDelete && <button className="button button-danger" type="button" onClick={() => { setDeleteConfirmation(""); setDeleteOpen(true); }} disabled={Boolean(busy)}><Trash2 size={17} /> Delete booking</button>}
          </div>
        </details>
      </div>

      {(paymentOpen || commissionOpen) && (
        <div className="content-card" style={{ marginTop: 14 }}>
          <p className="eyebrow">{commissionOpen ? "Commission ledger" : "Guest payment ledger"}</p>
          <p className="ledger-help">
            {commissionOpen
              ? `Record commission already paid to ${agentName || "the agent selected for this booking"}. This does not send money.`
              : "Payments record money received. Refunds and discounts reduce the guest balance without changing the original agreed total."}
          </p>
          <div className="form-grid three">
            <div className="field">
              <label htmlFor="ledger-amount">Amount</label>
              <input id="ledger-amount" type="number" inputMode="decimal" min="1" value={payment.amount} onChange={(event) => setPayment({ ...payment, amount: event.target.value })} autoFocus />
              {!commissionOpen && payment.direction === "payment" && guestBalance > 0 && (
                <button className="amount-quick-fill" type="button" onClick={() => setPayment({ ...payment, amount: String(guestBalance) })}>
                  Receive current balance · {formatINR(guestBalance)}
                </button>
              )}
              {commissionOpen && commissionBalance > 0 && (
                <button className="amount-quick-fill" type="button" onClick={() => setPayment({ ...payment, amount: String(commissionBalance) })}>
                  Use outstanding commission · {formatINR(commissionBalance)}
                </button>
              )}
            </div>
            {!commissionOpen && <div className="field"><label htmlFor="ledger-direction">Direction</label><select id="ledger-direction" value={payment.direction} onChange={(event) => setPayment({ ...payment, direction: event.target.value })}><option value="payment">Payment</option><option value="refund">Refund</option><option value="adjustment">Discount</option></select></div>}
            <div className="field"><label htmlFor="ledger-mode">Mode</label><select id="ledger-mode" value={payment.mode} onChange={(event) => setPayment({ ...payment, mode: event.target.value })}><option value="cash">Cash</option><option value="upi">UPI</option><option value="bank_transfer">Bank transfer</option><option value="card">Card</option><option value="other">Other</option></select></div>
            <div className="field"><label htmlFor="ledger-note">Note / reference</label><input id="ledger-note" value={payment.note} onChange={(event) => setPayment({ ...payment, note: event.target.value })} placeholder="Optional" /></div>
          </div>
          <div className="form-actions">
            <button className="button button-secondary" onClick={() => { setPaymentOpen(false); setCommissionOpen(false); }}>Close</button>
            <button className="button button-primary" onClick={() => recordPayment(commissionOpen)} disabled={Boolean(busy)}>Save transaction</button>
          </div>
        </div>
      )}
      {message && (
        <div
          className={message.toLowerCase().includes("failed") || message.toLowerCase().includes("too long") ? "notice notice-error" : "notice notice-success"}
          role={message.toLowerCase().includes("failed") || message.toLowerCase().includes("too long") ? "alert" : "status"}
          style={{ marginTop: 12 }}
        >
          <strong>{message}</strong>
          {confirmation && (
            <ConfirmationFileActions
              key={confirmation.url}
              confirmation={confirmation}
              onMessage={(nextMessage) => setMessage(nextMessage)}
            />
          )}
        </div>
      )}
      {deleteOpen && (
        <div className="modal-backdrop" role="presentation" onMouseDown={() => { if (busy !== "delete") setDeleteOpen(false); }}>
          <section
            className="modal-card delete-booking-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-booking-title"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <button className="modal-close" type="button" onClick={() => setDeleteOpen(false)} disabled={busy === "delete"} aria-label="Close">
              <X size={20} />
            </button>
            <div className="modal-icon modal-icon-danger"><AlertTriangle size={25} /></div>
            <p className="eyebrow">Permanent action</p>
            <h2 id="delete-booking-title">Delete {bookingReference}?</h2>
            <p className="muted">
              This permanently removes the booking, its payments, history and confirmation PDFs.
              The reserved dates will become available immediately. This cannot be undone.
            </p>
            <div className="field">
              <label htmlFor="delete-booking-confirmation">
                Type <strong>{DELETE_CONFIRMATION_WORD}</strong> to confirm
              </label>
              <input
                id="delete-booking-confirmation"
                value={deleteConfirmation}
                onChange={(event) => setDeleteConfirmation(event.target.value)}
                placeholder={DELETE_CONFIRMATION_WORD}
                autoComplete="off"
                autoFocus
              />
            </div>
            <div className="modal-actions">
              <button className="button button-secondary" type="button" onClick={() => setDeleteOpen(false)} disabled={busy === "delete"}>
                Keep booking
              </button>
              <button
                className="button button-danger"
                type="button"
                onClick={deleteBooking}
                disabled={busy === "delete" || deleteConfirmation.trim().toUpperCase() !== DELETE_CONFIRMATION_WORD}
              >
                {busy === "delete" ? <LoaderCircle className="spin" size={18} /> : <Trash2 size={18} />}
                {busy === "delete" ? "Deleting…" : "Delete permanently"}
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
