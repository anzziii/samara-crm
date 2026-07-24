"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Banknote, CheckCircle2, FileDown, LoaderCircle, Share2, XCircle } from "lucide-react";
import { getBrowserSupabase } from "@/lib/supabase/client";

type BookingActionsProps = {
  bookingId: string;
  status: string;
  agentId?: string | null;
  canEdit: boolean;
};

export function BookingActions({ bookingId, status, agentId, canEdit }: BookingActionsProps) {
  const router = useRouter();
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [commissionOpen, setCommissionOpen] = useState(false);
  const [payment, setPayment] = useState({ amount: "", direction: "payment", mode: "upi", note: "" });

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
      setMessage("Status updated.");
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

  async function generateConfirmation() {
    setBusy("confirmation");
    setMessage("");
    const response = await fetch(`/api/bookings/${bookingId}/confirmation`, { method: "POST" });
    const result = await response.json();
    setBusy("");
    if (!response.ok) {
      setMessage(result.error || "Confirmation generation failed.");
      return;
    }
    setMessage(`Confirmation v${result.version} generated.`);
    window.open(result.url, "_blank", "noopener,noreferrer");
    router.refresh();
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

  if (!canEdit) {
    return (
      <div className="form-actions">
        <button className="button button-secondary" onClick={shareBooking}><Share2 size={17} /> Share link</button>
      </div>
    );
  }

  return (
    <div>
      <div className="form-actions" style={{ flexWrap: "wrap", justifyContent: "flex-start" }}>
        {status === "confirmed" && <button className="button button-secondary" onClick={() => changeStatus("checked_in")} disabled={Boolean(busy)}><CheckCircle2 size={17} /> Check in</button>}
        {status === "checked_in" && <button className="button button-secondary" onClick={() => changeStatus("checked_out")} disabled={Boolean(busy)}><CheckCircle2 size={17} /> Check out</button>}
        {status === "blocked" && <button className="button button-secondary" onClick={() => changeStatus("confirmed")} disabled={Boolean(busy)}><CheckCircle2 size={17} /> Confirm block</button>}
        {status === "cancelled" && <button className="button button-secondary" onClick={() => changeStatus("confirmed")} disabled={Boolean(busy)}>Restore booking</button>}
        {!["cancelled", "checked_out"].includes(status) && <button className="button button-secondary" onClick={() => changeStatus("cancelled")} disabled={Boolean(busy)}><XCircle size={17} /> Cancel</button>}
        <button className="button button-secondary" onClick={() => setPaymentOpen(!paymentOpen)}><Banknote size={17} /> Record guest payment</button>
        {agentId && <button className="button button-secondary" onClick={() => setCommissionOpen(!commissionOpen)}><Banknote size={17} /> Pay commission</button>}
        <button className="button button-primary" onClick={generateConfirmation} disabled={Boolean(busy)}>
          {busy === "confirmation" ? <LoaderCircle className="spin" size={17} /> : <FileDown size={17} />} Generate confirmation
        </button>
        <button className="button button-secondary" onClick={shareBooking}><Share2 size={17} /> Share</button>
      </div>

      {(paymentOpen || commissionOpen) && (
        <div className="content-card" style={{ marginTop: 14 }}>
          <p className="eyebrow">{commissionOpen ? "Commission ledger" : "Guest payment ledger"}</p>
          <div className="form-grid three">
            <div className="field"><label>Amount</label><input type="number" min="1" value={payment.amount} onChange={(event) => setPayment({ ...payment, amount: event.target.value })} autoFocus /></div>
            {!commissionOpen && <div className="field"><label>Direction</label><select value={payment.direction} onChange={(event) => setPayment({ ...payment, direction: event.target.value })}><option value="payment">Payment</option><option value="refund">Refund</option><option value="adjustment">Adjustment</option></select></div>}
            <div className="field"><label>Mode</label><select value={payment.mode} onChange={(event) => setPayment({ ...payment, mode: event.target.value })}><option value="cash">Cash</option><option value="upi">UPI</option><option value="bank_transfer">Bank transfer</option><option value="card">Card</option><option value="other">Other</option></select></div>
            <div className="field"><label>Note / reference</label><input value={payment.note} onChange={(event) => setPayment({ ...payment, note: event.target.value })} placeholder="Optional" /></div>
          </div>
          <div className="form-actions">
            <button className="button button-secondary" onClick={() => { setPaymentOpen(false); setCommissionOpen(false); }}>Close</button>
            <button className="button button-primary" onClick={() => recordPayment(commissionOpen)} disabled={Boolean(busy)}>Save transaction</button>
          </div>
        </div>
      )}
      {message && <div className={message.toLowerCase().includes("failed") ? "notice notice-error" : "notice notice-warning"} style={{ marginTop: 12 }}>{message}</div>}
    </div>
  );
}
