"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarClock, LoaderCircle, Save } from "lucide-react";
import { getBrowserSupabase } from "@/lib/supabase/client";

export function BookingAutomationSettings({ initial, canEdit }: {
  initial: { auto_stay_status: boolean; auto_guest_payment: boolean; check_in_time: string; check_out_time: string; timezone: string };
  canEdit: boolean;
}) {
  const router = useRouter();
  const [stay, setStay] = useState(initial.auto_stay_status);
  const [payment, setPayment] = useState(initial.auto_guest_payment);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  async function save(event: React.FormEvent) {
    event.preventDefault();
    const supabase = getBrowserSupabase();
    if (!supabase || !canEdit) return;
    setBusy(true); setMessage("");
    try {
      const { error } = await supabase.rpc("set_booking_automation_settings", { p_auto_stay: stay, p_auto_payment: payment });
      if (error) throw error;
      setFailed(false);
      setMessage("Booking automation saved. Changes take effect within five minutes.");
      router.refresh();
    } catch (error) {
      setFailed(true); setMessage(error instanceof Error ? error.message : (error as { message?: string }).message || "Could not save booking automation.");
    } finally { setBusy(false); }
  }
  return (
    <form className="content-card settings-section" id="settings-booking-automation" onSubmit={save} aria-busy={busy}>
      <div className="settings-card-heading">
        <span className="settings-card-icon"><CalendarClock size={21} /></span>
        <div><p className="card-label">Routine work</p><h3>Booking automation</h3><p className="muted">Let the CRM handle routine stay updates and guest balance recording.</p></div>
      </div>
      <div className="automation-options">
        <label className="automation-option">
          <input type="checkbox" role="switch" checked={stay} disabled={!canEdit || busy} onChange={(event) => setStay(event.target.checked)} />
          <span><strong>Automatic check-in & check-out</strong><small>Check in at {timeLabel(initial.check_in_time)} and check out at {timeLabel(initial.check_out_time)} ({initial.timezone}). Runs even when the app is closed.</small></span>
        </label>
        <label className="automation-option">
          <input type="checkbox" role="switch" checked={payment} disabled={!canEdit || busy} onChange={(event) => setPayment(event.target.checked)} />
          <span><strong>Automatically record guest balance as received</strong><small>At check-in time, record the balance remaining after advances, refunds and discounts. This assumes payment was received; it does not verify or move money. Refunds and discounts stay editable.</small></span>
        </label>
      </div>
      <p className="field-help">Applies to current and upcoming stays from when enabled. Completed past stays and agent commission payments are unchanged. Turning a setting off restores manual controls; existing records remain in history.</p>
      {message && <div className={`notice ${failed ? "notice-error" : "notice-success"}`} role={failed ? "alert" : "status"}>{message}</div>}
      {canEdit && <div className="form-actions"><button className="button button-primary" disabled={busy}>{busy ? <LoaderCircle className="spin" size={17} /> : <Save size={17} />} Save booking automation</button></div>}
    </form>
  );
}

function timeLabel(value: string) {
  const [hour, minute] = value.split(":").map(Number);
  return `${hour % 12 || 12}:${String(minute).padStart(2, "0")} ${hour >= 12 ? "PM" : "AM"}`;
}
