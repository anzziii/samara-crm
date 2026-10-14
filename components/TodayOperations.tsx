"use client";
import { ModalLayer } from "@/components/ModalLayer";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  BadgeIndianRupee,
  BanknoteArrowDown,
  CheckCircle2,
  ChevronRight,
  CircleDollarSign,
  DoorOpen,
  LoaderCircle,
  LogOut,
  ReceiptIndianRupee,
  RotateCcw,
  X,
} from "lucide-react";
import { useState } from "react";
import { getBrowserSupabase } from "@/lib/supabase/client";
import { formatDate, formatINR } from "@/lib/domain";

export type TodayOperationBooking = {
  id: string;
  reference: string;
  guestName: string;
  phone: string;
  checkinDate: string;
  checkoutDate: string;
  status: string;
  units: string;
  guests: number;
  agentId: string | null;
  agentName: string | null;
  guestBalance: number;
  commissionBalance: number;
  reversiblePaymentId: string | null;
  reversiblePaymentAmount: number;
  phase: "arrival" | "in_house" | "departure";
};

type AdjustmentDraft = {
  booking: TodayOperationBooking;
  direction: "adjustment" | "refund";
  amount: string;
  note: string;
} | null;

export function TodayOperations({
  bookings,
  canEdit,
  autoStayStatus = false,
  autoGuestPayment = false,
}: {
  bookings: TodayOperationBooking[];
  canEdit: boolean;
  autoStayStatus?: boolean;
  autoGuestPayment?: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [adjustment, setAdjustment] = useState<AdjustmentDraft>(null);

  async function changeStatus(booking: TodayOperationBooking, nextStatus: "checked_in" | "checked_out") {
    const supabase = getBrowserSupabase();
    if (!supabase || !canEdit) return;
    setBusy(`${booking.id}:${nextStatus}`);
    setError("");
    setMessage("");
    const { error: updateError } = await supabase.rpc("change_booking_status", {
      p_booking_id: booking.id,
      p_new_status: nextStatus,
      p_reason: null,
    });
    setBusy("");
    if (updateError) {
      setError(updateError.message);
      return;
    }
    setMessage(`${booking.guestName} ${nextStatus === "checked_in" ? "checked in" : "checked out"}.`);
    router.refresh();
  }

  async function settleGuestBalance(booking: TodayOperationBooking) {
    if (booking.guestBalance <= 0) return;
    await recordTransaction({
      booking,
      amount: booking.guestBalance,
      table: "guest_payment_transactions",
      row: {
        direction: "payment",
        note: "Current guest balance received from Home",
      },
      success: `${booking.guestName}'s guest balance is cleared.`,
      busyKey: "guest",
    });
  }

  async function settleCommission(booking: TodayOperationBooking) {
    if (!booking.agentId || booking.commissionBalance <= 0) return;
    await recordTransaction({
      booking,
      amount: booking.commissionBalance,
      table: "commission_payment_transactions",
      row: {
        agent_id: booking.agentId,
        note: "Outstanding agent commission recorded from Home",
      },
      success: `${booking.agentName || "Agent"} commission is cleared.`,
      busyKey: "commission",
    });
  }

  async function reversePayment(booking: TodayOperationBooking) {
    if (!booking.reversiblePaymentId || booking.reversiblePaymentAmount <= 0) return;
    const confirmed = window.confirm(
      `Undo the last received payment of ${formatINR(booking.reversiblePaymentAmount)} for ${booking.guestName}? The guest due will increase by this amount.`,
    );
    if (!confirmed) return;

    const supabase = getBrowserSupabase();
    if (!supabase || !canEdit) return;
    setBusy(`${booking.id}:reversal`);
    setError("");
    setMessage("");
    const { error: reversalError } = await supabase.rpc("reverse_guest_payment", {
      p_payment_id: booking.reversiblePaymentId,
      p_note: "Payment receipt reversed from Home",
    });
    setBusy("");
    if (reversalError) {
      setError(reversalError.message);
      return;
    }
    setMessage(`${formatINR(booking.reversiblePaymentAmount)} payment receipt reversed for ${booking.guestName}.`);
    router.refresh();
  }

  async function saveAdjustment() {
    if (!adjustment) return;
    const amount = Number(adjustment.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      setError("Enter a valid refund or discount amount.");
      return;
    }
    const draft = adjustment;
    await recordTransaction({
      booking: draft.booking,
      amount,
      table: "guest_payment_transactions",
      row: {
        direction: draft.direction,
        note: draft.note.trim() || (draft.direction === "refund" ? "Refund recorded from Home" : "Discount recorded from Home"),
      },
      success: `${draft.direction === "refund" ? "Refund" : "Discount"} recorded for ${draft.booking.guestName}.`,
      busyKey: "adjustment",
    });
    setAdjustment(null);
  }

  async function recordTransaction({
    booking,
    amount,
    table,
    row,
    success,
    busyKey,
  }: {
    booking: TodayOperationBooking;
    amount: number;
    table: "guest_payment_transactions" | "commission_payment_transactions";
    row: Record<string, string>;
    success: string;
    busyKey: string;
  }) {
    const supabase = getBrowserSupabase();
    if (!supabase || !canEdit) return;
    setBusy(`${booking.id}:${busyKey}`);
    setError("");
    setMessage("");
    const { data: userData } = await supabase.auth.getUser();
    const { error: insertError } = await supabase.from(table).insert({
      booking_id: booking.id,
      amount,
      payment_mode: "upi",
      recorded_by: userData.user?.id,
      ...row,
    });
    setBusy("");
    if (insertError) {
      setError(insertError.message);
      return;
    }
    setMessage(success);
    router.refresh();
  }

  const sections: Array<{
    phase: TodayOperationBooking["phase"];
    eyebrow: string;
    title: string;
    empty: string;
  }> = [
    { phase: "arrival", eyebrow: "Arriving today", title: "Arrivals", empty: "No arrivals scheduled today." },
    { phase: "in_house", eyebrow: "At the property", title: "In house", empty: "No continuing stays today." },
    { phase: "departure", eyebrow: "Leaving today", title: "Departures", empty: "No departures scheduled today." },
  ];

  return (
    <section className="today-operations" aria-labelledby="today-operations-title">
      <div className="operations-heading">
        <div>
          <h3 id="today-operations-title">Property operations</h3>
        </div>
        <Link href="/bookings" className="button button-quiet">All bookings <ChevronRight size={17} /></Link>
      </div>

      {message && <div className="notice notice-success operations-notice" role="status"><CheckCircle2 size={18} />{message}</div>}
      {error && <div className="notice notice-error operations-notice" role="alert">{error}</div>}

      <div className="operations-columns">
        {sections.map((section) => {
          const sectionBookings = bookings.filter((booking) => booking.phase === section.phase);
          return (
            <div className={`operation-lane operation-lane-${section.phase}${sectionBookings.length ? "" : " operation-lane-empty"}`} key={section.phase}>
              <div className="operation-lane-heading">
                <div>
                  <h4>{section.title}</h4>
                </div>
                <strong>{sectionBookings.length}</strong>
              </div>
              <div className="operation-card-list">
                {sectionBookings.map((booking) => (
                  <article
                    className="today-booking-card record-card-link"
                    key={booking.id}
                    role="link"
                    tabIndex={0}
                    aria-label={`Open booking ${booking.reference} for ${booking.guestName}`}
                    onMouseEnter={() => router.prefetch(`/bookings/${booking.id}`)}
                    onClick={(event) => {
                      if (isInteractiveTarget(event.target) || window.getSelection()?.toString()) return;
                      router.push(`/bookings/${booking.id}`);
                    }}
                    onKeyDown={(event) => {
                      if (event.target !== event.currentTarget || (event.key !== "Enter" && event.key !== " ")) return;
                      event.preventDefault();
                      router.push(`/bookings/${booking.id}`);
                    }}
                  >
                    <div className="today-booking-head">
                      <div>
                        <Link href={`/bookings/${booking.id}`}>{booking.guestName}</Link>
                        <span>{booking.reference} · {booking.phone}</span>
                      </div>
                      <span className={`status-badge status-${booking.status}`}>{statusLabel(booking.status)}</span>
                    </div>
                    <div className="today-booking-stay">
                      <span><DoorOpen size={15} /> {booking.units}</span>
                      <span>{booking.guests} guest{booking.guests === 1 ? "" : "s"}</span>
                    </div>
                    <div className="today-booking-dates">
                      <span>{formatDate(booking.checkinDate)}</span>
                      <ChevronRight size={14} />
                      <span>{formatDate(booking.checkoutDate)}</span>
                    </div>
                    {(booking.guestBalance > 0 || booking.commissionBalance > 0) && (
                      <div className="today-money-flags">
                        {booking.guestBalance > 0 && <span><ReceiptIndianRupee size={14} /> Guest due {formatINR(booking.guestBalance)}</span>}
                        {booking.commissionBalance > 0 && <span><BadgeIndianRupee size={14} /> Agent due {formatINR(booking.commissionBalance)}</span>}
                      </div>
                    )}
                    {canEdit && (
                      <div className="today-action-grid">
                        {!autoStayStatus && booking.status === "confirmed" && (
                          <ActionButton
                            label="Check in"
                            icon={CheckCircle2}
                            primary
                            busy={busy === `${booking.id}:checked_in`}
                            disabled={Boolean(busy)}
                            onClick={() => changeStatus(booking, "checked_in")}
                          />
                        )}
                        {!autoStayStatus && booking.status === "checked_in" && (
                          <ActionButton
                            label="Check out"
                            icon={LogOut}
                            primary
                            busy={busy === `${booking.id}:checked_out`}
                            disabled={Boolean(busy)}
                            onClick={() => changeStatus(booking, "checked_out")}
                          />
                        )}
                        {!autoGuestPayment && booking.guestBalance > 0 && (
                          <ActionButton
                            label={`Receive ${formatINR(booking.guestBalance)}`}
                            icon={CircleDollarSign}
                            busy={busy === `${booking.id}:guest`}
                            disabled={Boolean(busy)}
                            onClick={() => settleGuestBalance(booking)}
                          />
                        )}
                        {!autoGuestPayment && booking.reversiblePaymentId && (
                          <ActionButton
                            label={`Undo received ${formatINR(booking.reversiblePaymentAmount)}`}
                            icon={RotateCcw}
                            danger
                            busy={busy === `${booking.id}:reversal`}
                            disabled={Boolean(busy)}
                            onClick={() => reversePayment(booking)}
                          />
                        )}
                        <ActionButton
                          label="Refund / discount"
                          icon={BanknoteArrowDown}
                          disabled={Boolean(busy)}
                          onClick={() => {
                            setError("");
                            setAdjustment({ booking, direction: "adjustment", amount: "", note: "" });
                          }}
                        />
                        {booking.agentId && booking.commissionBalance > 0 && (
                          <ActionButton
                            label={`Pay agent ${formatINR(booking.commissionBalance)}`}
                            icon={BadgeIndianRupee}
                            busy={busy === `${booking.id}:commission`}
                            disabled={Boolean(busy)}
                            onClick={() => settleCommission(booking)}
                          />
                        )}
                      </div>
                    )}
                  </article>
                ))}
                {!sectionBookings.length && <div className="operation-empty">{section.empty}</div>}
              </div>
            </div>
          );
        })}
      </div>

      {adjustment && (
        <ModalLayer>
        <div className="modal-backdrop" role="presentation" onMouseDown={() => !busy && setAdjustment(null)}>
          <section className="modal-card home-adjustment-modal" role="dialog" aria-modal="true" aria-labelledby="home-adjustment-title" onMouseDown={(event) => event.stopPropagation()}>
            <button className="modal-close" type="button" onClick={() => setAdjustment(null)} disabled={Boolean(busy)} aria-label="Close">
              <X size={20} />
            </button>
            <p className="eyebrow">Guest amount adjustment</p>
            <h2 id="home-adjustment-title">{adjustment.booking.guestName}</h2>
            <p className="muted">Both options reduce the remaining guest balance. A refund records money returned; a discount records money waived.</p>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="home-adjustment-type">Type</label>
                <select id="home-adjustment-type" value={adjustment.direction} onChange={(event) => setAdjustment({ ...adjustment, direction: event.target.value as "adjustment" | "refund" })}>
                  <option value="adjustment">Discount</option>
                  <option value="refund">Refund</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="home-adjustment-amount">Amount</label>
                <input
                  id="home-adjustment-amount"
                  type="number"
                  inputMode="decimal"
                  min="1"
                  value={adjustment.amount}
                  onChange={(event) => setAdjustment({ ...adjustment, amount: event.target.value })}
                  placeholder="0"
                  autoFocus
                />
              </div>
              <div className="field span-2">
                <label htmlFor="home-adjustment-note">Note</label>
                <input id="home-adjustment-note" value={adjustment.note} onChange={(event) => setAdjustment({ ...adjustment, note: event.target.value })} placeholder="Optional reason" />
              </div>
            </div>
            <div className="modal-actions">
              <button className="button button-secondary" type="button" onClick={() => setAdjustment(null)} disabled={Boolean(busy)}>Cancel</button>
              <button className="button button-primary" type="button" onClick={saveAdjustment} disabled={Boolean(busy)}>
                {busy.endsWith(":adjustment") ? <LoaderCircle className="spin" size={18} /> : <BanknoteArrowDown size={18} />}
                Save {adjustment.direction === "refund" ? "refund" : "discount"}
              </button>
            </div>
          </section>
        </div>
        </ModalLayer>
      )}
    </section>
  );
}

function ActionButton({
  label,
  icon: Icon,
  primary = false,
  danger = false,
  busy = false,
  disabled = false,
  onClick,
}: {
  label: string;
  icon: typeof CheckCircle2;
  primary?: boolean;
  danger?: boolean;
  busy?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button className={`today-action${primary ? " primary" : ""}${danger ? " danger" : ""}`} type="button" onClick={onClick} disabled={disabled}>
      {busy ? <LoaderCircle className="spin" size={16} /> : <Icon size={16} />}
      <span>{label}</span>
    </button>
  );
}

function statusLabel(status: string) {
  return status.replaceAll("_", " ").replace(/\b\w/g, (character) => character.toUpperCase());
}

function isInteractiveTarget(target: EventTarget | null) {
  return target instanceof Element && Boolean(target.closest("a, button, input, select, textarea, [role='button']"));
}
