"use client";

import { Children, cloneElement, isValidElement, useId, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { AlertTriangle, Save } from "lucide-react";
import { addDays, formatINR, formatUnitSummary, nightsBetween } from "@/lib/domain";
import { getBrowserSupabase } from "@/lib/supabase/client";
import { DateInput } from "@/components/DateInput";

type Booking = {
  id: string;
  reference: string;
  guest_name: string;
  phone_display: string;
  city: string | null;
  category: string;
  checkin_date: string;
  checkout_date: string;
  nights: number;
  adults: number;
  children: number;
  pricing_type: string;
  rate_amount: number | null;
  pricing_multiplier: number;
  total_amount: number;
  breakfast: string;
  source: string;
  agent_id: string | null;
  commission_fixed: number;
  notes: string | null;
};

export function BookingEditForm({
  booking,
  units,
  agents,
  initialUnits,
  initialPayment,
  initialPaymentMode,
  initialCommissionPaid,
}: {
  booking: Booking;
  units: Array<{ id: string; code: string }>;
  agents: Array<{ id: string; name: string }>;
  initialUnits: string[];
  initialPayment: number;
  initialPaymentMode: string;
  initialCommissionPaid: number;
}) {
  const router = useRouter();
  const [form, setForm] = useState({
    guestName: booking.guest_name,
    phone: booking.phone_display,
    city: booking.city ?? "",
    category: booking.category,
    checkin: booking.checkin_date,
    checkout: booking.checkout_date,
    nights: booking.nights,
    adults: booking.adults,
    children: booking.children,
    pricingType: booking.pricing_type,
    rate: Number(booking.rate_amount ?? 0),
    total: Number(booking.total_amount),
    initialPayment,
    paymentMode: initialPaymentMode,
    breakfast: booking.breakfast,
    source: booking.source,
    agentId: booking.agent_id ?? "",
    commissionFixed: Number(booking.commission_fixed),
    commissionPaid: initialCommissionPaid,
    notes: booking.notes ?? "",
  });
  const [selectedUnits, setSelectedUnits] = useState(initialUnits);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [mixWarning, setMixWarning] = useState(false);
  const [reason, setReason] = useState("");
  const guestBalance = Math.max(0, form.total - form.initialPayment);
  const commissionBalance = Math.max(0, form.commissionFixed - form.commissionPaid);

  function set(key: keyof typeof form, value: string | number) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function updateDate(key: "checkin" | "checkout" | "nights", value: string | number) {
    setForm((current) => {
      if (key === "nights") {
        const nights = Math.max(1, Number(value));
        return { ...current, nights, checkout: addDays(current.checkin, nights) };
      }
      if (key === "checkin") {
        const checkin = String(value);
        return { ...current, checkin, checkout: addDays(checkin, current.nights) };
      }
      const nights = Math.max(1, nightsBetween(current.checkin, String(value)));
      return { ...current, nights, checkout: addDays(current.checkin, nights) };
    });
  }

  async function submit(allowMix = false) {
    if (!selectedUnits.length) return setError("Select at least one unit.");
    if (allowMix && !reason.trim()) return setError("Add a reason for the category-mixing exception.");
    if (form.initialPayment > form.total) return setError("Advance received cannot be greater than the booking total.");
    if (form.source === "agent" && form.commissionPaid > form.commissionFixed) {
      return setError("Commission paid cannot be greater than the fixed commission.");
    }
    if (form.source === "agent" && !form.agentId) return setError("Choose an agent for this booking.");
    const supabase = getBrowserSupabase();
    if (!supabase) return setError("Production connection unavailable.");
    setBusy(true);
    setError("");
    const payload = {
      guest_name: form.guestName,
      phone: form.phone,
      city: form.city,
      category: form.category,
      checkin_date: form.checkin,
      checkout_date: form.checkout,
      adults: form.adults,
      children: form.children,
      pricing_type: form.pricingType,
      rate_amount: form.pricingType === "custom" ? null : form.rate,
      pricing_multiplier: form.pricingType === "custom" ? 1 : form.pricingType === "per_room" ? selectedUnits.length : form.adults + form.children,
      total_amount: form.total,
      initial_payment: form.initialPayment,
      payment_mode: form.paymentMode,
      breakfast: form.breakfast,
      source: form.source,
      agent_id: form.source === "agent" ? form.agentId : null,
      commission_fixed: form.source === "agent" ? form.commissionFixed : 0,
      commission_paid: form.source === "agent" ? form.commissionPaid : 0,
      notes: form.notes,
    };
    const { error: updateError } = await supabase.rpc("edit_booking_complete", {
      p_booking_id: booking.id,
      payload,
      unit_codes: selectedUnits,
      allow_category_mix: allowMix,
      category_mix_reason: allowMix ? reason : null,
    });
    setBusy(false);
    if (updateError) {
      if (updateError.message.includes("CATEGORY_MIX_CONFIRMATION_REQUIRED")) {
        setMixWarning(true);
        return;
      }
      if (updateError.message.toLowerCase().includes("conflict")) {
        setError("A selected unit conflicts with another active booking for these dates.");
        return;
      }
      setError(updateError.message);
      return;
    }
    router.push(`/bookings/${booking.id}`);
    router.refresh();
  }

  return (
    <div>
      <div className="page-heading">
        <div><p className="eyebrow">{booking.reference}</p><h2>Edit booking</h2><p className="muted">Material changes are versioned and written to the audit log.</p></div>
      </div>
      <div className="detail-grid">
        <form className="form-card" aria-busy={busy} onSubmit={(event) => { event.preventDefault(); submit(false); }}>
          <section className="form-section">
            <div className="form-section-heading"><h3>Guest</h3></div>
            <div className="form-grid">
              <Field label="Guest name"><input value={form.guestName} onChange={(e) => set("guestName", e.target.value)} autoComplete="name" /></Field>
              <Field label="Phone"><input value={form.phone} onChange={(e) => set("phone", e.target.value)} inputMode="tel" autoComplete="tel" /></Field>
              <Field label="City"><input value={form.city} onChange={(e) => set("city", e.target.value)} autoComplete="address-level2" /></Field>
              <Field label="Category"><select value={form.category} onChange={(e) => set("category", e.target.value)}><option value="family">Family</option><option value="bachelors">Bachelors</option><option value="couple">Couple</option><option value="group">Group</option><option value="corporate">Corporate</option></select></Field>
            </div>
          </section>
          <section className="form-section">
            <div className="form-section-heading"><h3>Stay</h3></div>
            <div className="form-grid three">
              <Field label="Check-in"><DateInput ariaLabel="Check-in date" required value={form.checkin} onChange={(value) => updateDate("checkin", value)} /></Field>
              <Field label="Nights"><input type="number" inputMode="numeric" min="1" value={form.nights} onChange={(e) => updateDate("nights", Number(e.target.value))} /></Field>
              <Field label="Check-out"><DateInput ariaLabel="Check-out date" required value={form.checkout} onChange={(value) => updateDate("checkout", value)} /></Field>
              <Field label="Adults"><input type="number" inputMode="numeric" min="0" value={form.adults} onChange={(e) => set("adults", Number(e.target.value))} /></Field>
              <Field label="Children"><input type="number" inputMode="numeric" min="0" value={form.children} onChange={(e) => set("children", Number(e.target.value))} /></Field>
            </div>
            <div className="unit-selector" style={{ marginTop: 16 }}>
              {units.map((unit) => <div className="unit-option" key={unit.id}><input id={unit.id} type="checkbox" checked={selectedUnits.includes(unit.code)} onChange={() => setSelectedUnits((current) => current.includes(unit.code) ? current.filter((code) => code !== unit.code) : [...current, unit.code])} /><label htmlFor={unit.id}>{unit.code}</label></div>)}
            </div>
          </section>
          <section className="form-section">
            <div className="form-section-heading"><h3>Pricing & payments</h3><p>Correct the agreed price and the original advance recorded when this booking was created.</p></div>
            <div className="form-grid">
              <Field label="Rate breakdown"><select value={form.pricingType} onChange={(e) => set("pricingType", e.target.value)}><option value="custom">No rate breakdown</option><option value="per_room">Per room</option><option value="per_person">Per guest</option></select></Field>
              {form.pricingType !== "custom" && <Field label="Rate"><input type="number" inputMode="decimal" min="0" value={form.rate} onChange={(e) => set("rate", Number(e.target.value))} /></Field>}
              <Field label="Total"><input type="number" inputMode="decimal" min="0" value={form.total || ""} placeholder="0" onChange={(e) => set("total", e.target.value === "" ? 0 : Number(e.target.value))} /></Field>
              <Field label="Advance received"><input type="number" inputMode="decimal" min="0" value={form.initialPayment || ""} placeholder="0" onChange={(e) => set("initialPayment", e.target.value === "" ? 0 : Number(e.target.value))} /><span className="field-help">Edits the original advance. Later ledger entries remain separate.</span></Field>
              <Field label="Advance payment mode"><select value={form.paymentMode} onChange={(e) => set("paymentMode", e.target.value)}><option value="upi">Online / UPI</option><option value="bank_transfer">Bank transfer</option><option value="card">Card</option><option value="cash">Cash</option><option value="other">Other</option></select></Field>
              <Field label="Breakfast"><select value={form.breakfast} onChange={(e) => set("breakfast", e.target.value)}><option value="included">Included</option><option value="not_included">Not included</option></select></Field>
            </div>
          </section>
          <section className="form-section">
            <div className="form-section-heading"><h3>Source, commission & notes</h3><p>Changing these values updates the booking and its original commission record together.</p></div>
            <div className="form-grid">
              <Field label="Source"><select value={form.source} onChange={(e) => set("source", e.target.value)}><option value="direct">Direct</option><option value="agent">Agent</option></select></Field>
              {form.source === "agent" && <><Field label="Agent"><select value={form.agentId} onChange={(e) => set("agentId", e.target.value)}><option value="">Choose agent…</option>{agents.map((agent) => <option value={agent.id} key={agent.id}>{agent.name}</option>)}</select></Field><Field label="Commission fixed"><input type="number" inputMode="decimal" min="0" value={form.commissionFixed || ""} placeholder="0" onChange={(e) => set("commissionFixed", e.target.value === "" ? 0 : Number(e.target.value))} /></Field><Field label="Commission paid initially"><input type="number" inputMode="decimal" min="0" value={form.commissionPaid || ""} placeholder="0" onChange={(e) => set("commissionPaid", e.target.value === "" ? 0 : Number(e.target.value))} /><span className="field-help">Edits only the commission recorded with the original booking.</span></Field></>}
              <Field label="Notes" className="span-2"><textarea value={form.notes} onChange={(e) => set("notes", e.target.value)} /></Field>
            </div>
          </section>
          {mixWarning && <div className="notice notice-warning"><AlertTriangle size={18} /><div><strong>Family/Bachelors mix detected.</strong><input className="form-control" style={{ marginTop: 8, width: "100%" }} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason for exception" /></div></div>}
          {error && <div className="notice notice-error" role="alert"><AlertTriangle size={18} />{error}</div>}
          <div className="form-actions"><Link href={`/bookings/${booking.id}`} className="button button-secondary">Cancel</Link><button type="button" className="button button-primary" disabled={busy} onClick={() => submit(mixWarning)}><Save size={17} />{busy ? "Saving…" : mixWarning ? "Confirm exception & save" : "Save changes"}</button></div>
        </form>
        <aside className="stack"><div className="content-card form-summary"><p className="eyebrow">Updated summary</p><h3>{form.guestName}</h3><dl className="detail-list"><Detail label="Stay" value={`${form.nights} nights`} /><Detail label="Units" value={formatUnitSummary(selectedUnits)} /><Detail label="Guests" value={`${form.adults + form.children}`} /><Detail label="Total" value={formatINR(form.total)} /><Detail label="Initial advance" value={formatINR(form.initialPayment)} /><Detail label="Balance before later ledger entries" value={formatINR(guestBalance)} />{form.source === "agent" && <Detail label="Initial commission balance" value={formatINR(commissionBalance)} />}</dl><p className="field-help">Availability, calendar, reports and latest confirmation preview update together after save.</p></div></aside>
      </div>
    </div>
  );
}

function Field({ label, children, className = "" }: { label: string; children: React.ReactNode; className?: string }) {
  const generatedId = useId();
  const control = Children.toArray(children).find(
    (child) => isValidElement(child) && typeof child.type === "string" && ["input", "select", "textarea"].includes(child.type),
  );
  const controlId = isValidElement<{ id?: string }>(control) ? control.props.id || generatedId : "";
  let controlAssigned = false;
  const labelledChildren = Children.map(children, (child) => {
    const isNativeControl =
      isValidElement<{ id?: string }>(child)
      && typeof child.type === "string"
      && ["input", "select", "textarea"].includes(child.type);
    if (!controlAssigned && isNativeControl) {
      controlAssigned = true;
      return cloneElement(child, { id: child.props.id || controlId });
    }
    return child;
  });
  return (
    <div className={`field ${className}`}>
      {controlId ? <label htmlFor={controlId}>{label}</label> : <span className="field-label">{label}</span>}
      {labelledChildren}
    </div>
  );
}
function Detail({ label, value }: { label: string; value: string }) {
  return <div className="detail-item"><dt>{label}</dt><dd>{value}</dd></div>;
}
