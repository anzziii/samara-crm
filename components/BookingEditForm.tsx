"use client";

import { useState } from "react";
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
}: {
  booking: Booking;
  units: Array<{ id: string; code: string }>;
  agents: Array<{ id: string; name: string }>;
  initialUnits: string[];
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
    breakfast: booking.breakfast,
    source: booking.source,
    agentId: booking.agent_id ?? "",
    commissionFixed: Number(booking.commission_fixed),
    notes: booking.notes ?? "",
  });
  const [selectedUnits, setSelectedUnits] = useState(initialUnits);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [mixWarning, setMixWarning] = useState(false);
  const [reason, setReason] = useState("");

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
      breakfast: form.breakfast,
      source: form.source,
      agent_id: form.source === "agent" ? form.agentId : null,
      commission_fixed: form.source === "agent" ? form.commissionFixed : 0,
      notes: form.notes,
    };
    const { error: updateError } = await supabase.rpc("update_booking", {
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
        <form className="form-card" onSubmit={(event) => { event.preventDefault(); submit(false); }}>
          <section className="form-section">
            <div className="form-section-heading"><h3>Guest</h3></div>
            <div className="form-grid">
              <Field label="Guest name"><input value={form.guestName} onChange={(e) => set("guestName", e.target.value)} /></Field>
              <Field label="Phone"><input value={form.phone} onChange={(e) => set("phone", e.target.value)} /></Field>
              <Field label="City"><input value={form.city} onChange={(e) => set("city", e.target.value)} /></Field>
              <Field label="Category"><select value={form.category} onChange={(e) => set("category", e.target.value)}><option value="family">Family</option><option value="bachelors">Bachelors</option><option value="couple">Couple</option><option value="group">Group</option><option value="corporate">Corporate</option></select></Field>
            </div>
          </section>
          <section className="form-section">
            <div className="form-section-heading"><h3>Stay</h3></div>
            <div className="form-grid three">
              <Field label="Check-in"><DateInput ariaLabel="Check-in date" required value={form.checkin} onChange={(value) => updateDate("checkin", value)} /></Field>
              <Field label="Nights"><input type="number" min="1" value={form.nights} onChange={(e) => updateDate("nights", Number(e.target.value))} /></Field>
              <Field label="Check-out"><DateInput ariaLabel="Check-out date" required value={form.checkout} onChange={(value) => updateDate("checkout", value)} /></Field>
              <Field label="Adults"><input type="number" min="0" value={form.adults} onChange={(e) => set("adults", Number(e.target.value))} /></Field>
              <Field label="Children"><input type="number" min="0" value={form.children} onChange={(e) => set("children", Number(e.target.value))} /></Field>
            </div>
            <div className="unit-selector" style={{ marginTop: 16 }}>
              {units.map((unit) => <div className="unit-option" key={unit.id}><input id={unit.id} type="checkbox" checked={selectedUnits.includes(unit.code)} onChange={() => setSelectedUnits((current) => current.includes(unit.code) ? current.filter((code) => code !== unit.code) : [...current, unit.code])} /><label htmlFor={unit.id}>{unit.code}</label></div>)}
            </div>
          </section>
          <section className="form-section">
            <div className="form-section-heading"><h3>Price, source & notes</h3></div>
            <div className="form-grid">
              <Field label="Rate breakdown"><select value={form.pricingType} onChange={(e) => set("pricingType", e.target.value)}><option value="custom">No rate breakdown</option><option value="per_room">Per room</option><option value="per_person">Per guest</option></select></Field>
              {form.pricingType !== "custom" && <Field label="Rate"><input type="number" min="0" value={form.rate} onChange={(e) => set("rate", Number(e.target.value))} /></Field>}
              <Field label="Total"><input type="number" min="0" value={form.total || ""} placeholder="0" onChange={(e) => set("total", e.target.value === "" ? 0 : Number(e.target.value))} /></Field>
              <Field label="Breakfast"><select value={form.breakfast} onChange={(e) => set("breakfast", e.target.value)}><option value="included">Included</option><option value="not_included">Not included</option></select></Field>
              <Field label="Source"><select value={form.source} onChange={(e) => set("source", e.target.value)}><option value="direct">Direct</option><option value="agent">Agent</option></select></Field>
              {form.source === "agent" && <><Field label="Agent"><select value={form.agentId} onChange={(e) => set("agentId", e.target.value)}>{agents.map((agent) => <option value={agent.id} key={agent.id}>{agent.name}</option>)}</select></Field><Field label="Commission fixed"><input type="number" min="0" value={form.commissionFixed} onChange={(e) => set("commissionFixed", Number(e.target.value))} /></Field></>}
              <Field label="Notes" className="span-2"><textarea value={form.notes} onChange={(e) => set("notes", e.target.value)} /></Field>
            </div>
          </section>
          {mixWarning && <div className="notice notice-warning"><AlertTriangle size={18} /><div><strong>Family/Bachelors mix detected.</strong><input className="form-control" style={{ marginTop: 8, width: "100%" }} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason for exception" /></div></div>}
          {error && <div className="notice notice-error"><AlertTriangle size={18} />{error}</div>}
          <div className="form-actions"><Link href={`/bookings/${booking.id}`} className="button button-secondary">Cancel</Link><button type="button" className="button button-primary" disabled={busy} onClick={() => submit(mixWarning)}><Save size={17} />{busy ? "Saving…" : mixWarning ? "Confirm exception & save" : "Save changes"}</button></div>
        </form>
        <aside className="stack"><div className="content-card form-summary"><p className="eyebrow">Updated summary</p><h3>{form.guestName}</h3><dl className="detail-list"><Detail label="Stay" value={`${form.nights} nights`} /><Detail label="Units" value={formatUnitSummary(selectedUnits)} /><Detail label="Guests" value={`${form.adults + form.children}`} /><Detail label="Total" value={formatINR(form.total)} /></dl><p className="field-help">Availability, calendar, reports and latest confirmation preview update together after save.</p></div></aside>
      </div>
    </div>
  );
}

function Field({ label, children, className = "" }: { label: string; children: React.ReactNode; className?: string }) {
  return <div className={`field ${className}`}><label>{label}</label>{children}</div>;
}
function Detail({ label, value }: { label: string; value: string }) {
  return <div className="detail-item"><dt>{label}</dt><dd>{value}</dd></div>;
}
