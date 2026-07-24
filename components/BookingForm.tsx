"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { AlertTriangle, Check, ChevronLeft, Save } from "lucide-react";
import {
  addDays,
  calculatePrice,
  formatINR,
  formatUnitSummary,
  nightsBetween,
  reverseRate,
} from "@/lib/domain";
import { getBrowserSupabase } from "@/lib/supabase/client";

type Unit = { id: string; code: string; capacity: number; unit_type: string };
type Agent = { id: string; name: string };

export function BookingForm({ units, agents }: { units: Unit[]; agents: Agent[] }) {
  const router = useRouter();
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const dayAfter = new Date(tomorrow);
  dayAfter.setDate(dayAfter.getDate() + 1);
  const iso = (date: Date) => date.toISOString().slice(0, 10);

  const [form, setForm] = useState({
    guestName: "",
    phone: "",
    city: "",
    category: "family",
    checkin: iso(tomorrow),
    checkout: iso(dayAfter),
    nights: 1,
    adults: 2,
    children: 0,
    pricingType: "per_room",
    rate: 0,
    total: 0,
    initialPayment: 0,
    paymentMode: "upi",
    breakfast: "included",
    source: "direct",
    agentId: "",
    agentName: "",
    commissionFixed: 0,
    commissionPaid: 0,
    status: "confirmed",
    blockType: "24_hours",
    notes: "",
  });
  const [selectedUnits, setSelectedUnits] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [mixWarning, setMixWarning] = useState(false);
  const [mixReason, setMixReason] = useState("");

  const guests = form.adults + form.children;
  const multiplier = form.pricingType === "per_room" ? selectedUnits.length : guests;
  const balance = form.total - form.initialPayment;
  const commissionBalance = form.commissionFixed - form.commissionPaid;

  const capacity = useMemo(
    () =>
      units
        .filter((unit) => selectedUnits.includes(unit.code))
        .reduce((sum, unit) => sum + unit.capacity, 0),
    [selectedUnits, units],
  );

  function set<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function updateStay(key: "checkin" | "checkout" | "nights", value: string | number) {
    setForm((current) => {
      if (key === "nights") {
        const nights = Math.max(1, Number(value));
        return { ...current, nights, checkout: addDays(current.checkin, nights) };
      }
      if (key === "checkin") {
        const checkin = String(value);
        return { ...current, checkin, checkout: addDays(checkin, current.nights) };
      }
      const checkout = String(value);
      const nights = Math.max(1, nightsBetween(current.checkin, checkout));
      return { ...current, checkout: addDays(current.checkin, nights), nights };
    });
  }

  function updateRate(value: number) {
    setForm((current) => ({
      ...current,
      rate: value,
      total: calculatePrice({
        type: current.pricingType as "per_room" | "per_person" | "custom",
        rate: value,
        roomCount: selectedUnits.length,
        guests,
        nights: current.nights,
        customTotal: current.total,
      }),
    }));
  }

  function updateTotal(value: number) {
    setForm((current) => ({
      ...current,
      total: value,
      rate:
        reverseRate({
          type: current.pricingType as "per_room" | "per_person" | "custom",
          total: value,
          roomCount: selectedUnits.length,
          guests,
          nights: current.nights,
        }) ?? current.rate,
    }));
  }

  function toggleUnit(code: string) {
    setSelectedUnits((current) => {
      const next = current.includes(code)
        ? current.filter((unit) => unit !== code)
        : [...current, code];
      setForm((existing) => ({
        ...existing,
        total:
          existing.pricingType === "per_room" && existing.rate > 0
            ? existing.rate * next.length * existing.nights
            : existing.total,
      }));
      return next;
    });
  }

  async function submit(allowMix = false) {
    setError("");
    if (!form.guestName.trim() || !form.phone.trim()) {
      setError("Guest name and phone number are required.");
      return;
    }
    if (!selectedUnits.length) {
      setError("Select at least one unit.");
      return;
    }
    if (form.total < 0 || form.initialPayment > form.total) {
      setError("Payment cannot be greater than the booking total.");
      return;
    }
    if (allowMix && !mixReason.trim()) {
      setError("Add a short reason for the Family/Bachelors exception.");
      return;
    }
    const supabase = getBrowserSupabase();
    if (!supabase) {
      setError("The production connection is unavailable.");
      return;
    }
    setSubmitting(true);

    let agentId = form.agentId;
    if (form.source === "agent" && !agentId && form.agentName.trim()) {
      const { data: createdAgent, error: agentError } = await supabase
        .from("agents")
        .insert({ name: form.agentName.trim() })
        .select("id")
        .single();
      if (agentError) {
        const { data: matched } = await supabase
          .from("agents")
          .select("id")
          .ilike("name", form.agentName.trim())
          .maybeSingle();
        agentId = matched?.id ?? "";
      } else {
        agentId = createdAgent.id;
      }
    }
    if (form.source === "agent" && !agentId) {
      setSubmitting(false);
      setError("Choose or create an agent for this booking.");
      return;
    }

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
      pricing_multiplier: form.pricingType === "per_room" ? selectedUnits.length : Math.max(guests, 1),
      total_amount: form.total,
      initial_payment: form.initialPayment,
      payment_mode: form.paymentMode,
      breakfast: form.breakfast,
      source: form.source,
      agent_id: form.source === "agent" ? agentId : null,
      commission_fixed: form.source === "agent" ? form.commissionFixed : 0,
      commission_paid: form.source === "agent" ? form.commissionPaid : 0,
      status: form.status,
      block_type: form.status === "blocked" ? form.blockType : null,
      notes: form.notes,
    };

    const { data, error: createError } = await supabase.rpc("create_booking", {
      payload,
      unit_codes: selectedUnits,
      allow_category_mix: allowMix,
      category_mix_reason: allowMix ? mixReason : null,
    });
    setSubmitting(false);
    if (createError) {
      if (createError.message.includes("CATEGORY_MIX_CONFIRMATION_REQUIRED")) {
        setMixWarning(true);
        return;
      }
      if (createError.message.toLowerCase().includes("conflict")) {
        setError("One or more selected units were booked by someone else for these dates. Refresh availability and choose another unit.");
        return;
      }
      setError(createError.message);
      return;
    }
    const created = Array.isArray(data) ? data[0] : data;
    router.push(`/bookings/${created.id}`);
    router.refresh();
  }

  return (
    <div>
      <div className="page-heading">
        <div>
          <p className="eyebrow">Fast one-page entry</p>
          <h2>New booking</h2>
          <p className="muted">Guest, stay, money and source in one scroll.</p>
        </div>
        <Link href="/bookings" className="button button-secondary"><ChevronLeft size={18} /> Bookings</Link>
      </div>

      <div className="detail-grid">
        <form className="form-card" onSubmit={(event) => { event.preventDefault(); submit(false); }}>
          <section className="form-section">
            <div className="form-section-heading"><h3>1. Guest details</h3><p>Required identity and contact information.</p></div>
            <div className="form-grid">
              <Field label="Guest name" required><input value={form.guestName} onChange={(e) => set("guestName", e.target.value)} placeholder="Full name" /></Field>
              <Field label="Phone" required><input value={form.phone} onChange={(e) => set("phone", e.target.value)} inputMode="tel" placeholder="+91…" /></Field>
              <Field label="City"><input value={form.city} onChange={(e) => set("city", e.target.value)} placeholder="Optional" /></Field>
              <Field label="Guest category" required>
                <select value={form.category} onChange={(e) => set("category", e.target.value)}>
                  <option value="family">Family</option><option value="bachelors">Bachelors</option>
                  <option value="couple">Couple</option><option value="group">Group</option><option value="corporate">Corporate</option>
                </select>
              </Field>
            </div>
          </section>

          <section className="form-section">
            <div className="form-section-heading"><h3>2. Stay details</h3><p>Checkout day remains available for the next guest.</p></div>
            <div className="form-grid three">
              <Field label="Check-in" required><input type="date" value={form.checkin} onChange={(e) => updateStay("checkin", e.target.value)} /></Field>
              <Field label="Nights" required><input type="number" min="1" max="90" value={form.nights} onChange={(e) => updateStay("nights", Number(e.target.value))} /></Field>
              <Field label="Check-out" required><input type="date" value={form.checkout} onChange={(e) => updateStay("checkout", e.target.value)} /></Field>
              <Field label="Adults"><input type="number" min="0" value={form.adults} onChange={(e) => set("adults", Number(e.target.value))} /></Field>
              <Field label="Children"><input type="number" min="0" value={form.children} onChange={(e) => set("children", Number(e.target.value))} /></Field>
              <Field label="Total guests"><input readOnly value={guests} /></Field>
            </div>
          </section>

          <section className="form-section">
            <div className="form-section-heading"><h3>3. Unit selection</h3><p>Capacity selected: {capacity || 0} guests.</p></div>
            <button type="button" className="button button-secondary" onClick={() => setSelectedUnits(selectedUnits.length === units.length ? [] : units.map((unit) => unit.code))}>
              <Check size={17} /> {selectedUnits.length === units.length ? "Clear full property" : "Select full property"}
            </button>
            <div className="unit-selector" style={{ marginTop: 12 }}>
              {units.map((unit) => (
                <div className="unit-option" key={unit.id}>
                  <input id={`unit-${unit.id}`} type="checkbox" checked={selectedUnits.includes(unit.code)} onChange={() => toggleUnit(unit.code)} />
                  <label htmlFor={`unit-${unit.id}`}>{unit.code}<small>{unit.unit_type} · {unit.capacity} pax</small></label>
                </div>
              ))}
            </div>
          </section>

          <section className="form-section">
            <div className="form-section-heading"><h3>4. Pricing & guest payments</h3><p>Total remains editable in every pricing mode.</p></div>
            <div className="form-grid three">
              <Field label="Pricing type">
                <select value={form.pricingType} onChange={(e) => set("pricingType", e.target.value)}>
                  <option value="per_room">Per room</option><option value="per_person">Per person</option><option value="custom">Custom</option>
                </select>
              </Field>
              {form.pricingType !== "custom" && <Field label={form.pricingType === "per_room" ? "Rate / room / night" : "Rate / person / night"}><input type="number" min="0" value={form.rate} onChange={(e) => updateRate(Number(e.target.value))} /></Field>}
              <Field label="Total amount" required><input type="number" min="0" value={form.total} onChange={(e) => updateTotal(Number(e.target.value))} /></Field>
              <Field label="Advance received"><input type="number" min="0" value={form.initialPayment} onChange={(e) => set("initialPayment", Number(e.target.value))} /></Field>
              <Field label="Payment mode">
                <select value={form.paymentMode} onChange={(e) => set("paymentMode", e.target.value)}>
                  <option value="cash">Cash</option><option value="upi">UPI</option><option value="bank_transfer">Bank transfer</option><option value="card">Card</option><option value="other">Other</option>
                </select>
              </Field>
              <Field label="Breakfast">
                <select value={form.breakfast} onChange={(e) => set("breakfast", e.target.value)}>
                  <option value="included">Included</option><option value="not_included">Not included</option>
                </select>
              </Field>
            </div>
          </section>

          <section className="form-section">
            <div className="form-section-heading"><h3>5. Source & commission</h3><p>Agent commission is tracked separately from guest payments.</p></div>
            <div className="form-grid">
              <Field label="Booking source">
                <select value={form.source} onChange={(e) => set("source", e.target.value)}>
                  <option value="direct">Direct</option><option value="agent">Agent</option>
                </select>
              </Field>
              {form.source === "agent" && (
                <>
                  <Field label="Agent">
                    <select value={form.agentId} onChange={(e) => set("agentId", e.target.value)}>
                      <option value="">Create from typed name…</option>
                      {agents.map((agent) => <option value={agent.id} key={agent.id}>{agent.name}</option>)}
                    </select>
                  </Field>
                  {!form.agentId && <Field label="New agent name"><input value={form.agentName} onChange={(e) => set("agentName", e.target.value)} placeholder="Exact agent name" /></Field>}
                  <Field label="Commission fixed"><input type="number" min="0" value={form.commissionFixed} onChange={(e) => set("commissionFixed", Number(e.target.value))} /></Field>
                  <Field label="Commission paid now"><input type="number" min="0" max={form.commissionFixed} value={form.commissionPaid} onChange={(e) => set("commissionPaid", Number(e.target.value))} /></Field>
                </>
              )}
            </div>
          </section>

          <section className="form-section">
            <div className="form-section-heading"><h3>6. Notes & initial status</h3><p>Only Confirmed and Blocked are available at creation.</p></div>
            <div className="form-grid">
              <Field label="Initial status">
                <select value={form.status} onChange={(e) => set("status", e.target.value)}>
                  <option value="confirmed">Confirmed</option><option value="blocked">Blocked</option>
                </select>
              </Field>
              {form.status === "blocked" && <Field label="Block duration"><select value={form.blockType} onChange={(e) => set("blockType", e.target.value)}><option value="24_hours">24 hours</option><option value="3_days">3 days</option></select></Field>}
              <Field label="Notes" className="span-2"><textarea value={form.notes} onChange={(e) => set("notes", e.target.value)} placeholder="Special requests, caretaker notes or internal context" /></Field>
            </div>
          </section>

          {mixWarning && (
            <div className="notice notice-warning">
              <AlertTriangle size={20} />
              <div>
                <strong>Family/Bachelors mix detected</strong>
                <p>This is allowed only as an explicit exception. Add a reason, then confirm.</p>
                <input className="form-control" value={mixReason} onChange={(e) => setMixReason(e.target.value)} placeholder="Reason for exception" />
              </div>
            </div>
          )}
          {error && <div className="notice notice-error" role="alert"><AlertTriangle size={18} /> {error}</div>}
          <div className="form-actions">
            <Link href="/bookings" className="button button-secondary">Cancel</Link>
            {mixWarning ? (
              <button type="button" className="button button-primary" disabled={submitting} onClick={() => submit(true)}><AlertTriangle size={18} /> Confirm exception & save</button>
            ) : (
              <button className="button button-primary" disabled={submitting}><Save size={18} /> {submitting ? "Saving…" : "Save booking"}</button>
            )}
          </div>
        </form>

        <aside className="stack">
          <div className="content-card form-summary">
            <p className="eyebrow">Live booking summary</p>
            <h3>{form.guestName || "New guest"}</h3>
            <dl className="detail-list">
              <Detail label="Stay" value={`${form.nights} night${form.nights === 1 ? "" : "s"}`} />
              <Detail label="Units" value={formatUnitSummary(selectedUnits) || "None selected"} />
              <Detail label="Guests" value={`${guests} · capacity ${capacity}`} />
              <Detail label="Rate basis" value={`${form.pricingType.replace("_", " ")} · ${multiplier}×`} />
              <Detail label="Advance" value={formatINR(form.initialPayment)} />
              <Detail label="Guest balance" value={formatINR(balance)} />
              {form.source === "agent" && <Detail label="Commission balance" value={formatINR(commissionBalance)} />}
            </dl>
            <div className="summary-total">{formatINR(form.total)}</div>
            <span className="field-help">Agreed booking total</span>
          </div>
        </aside>
      </div>
    </div>
  );
}

function Field({ label, required, children, className = "" }: { label: string; required?: boolean; children: React.ReactNode; className?: string }) {
  return <div className={`field ${className}`}><label>{label}{required ? " *" : ""}</label>{children}</div>;
}

function Detail({ label, value }: { label: string; value: string }) {
  return <div className="detail-item"><dt>{label}</dt><dd>{value}</dd></div>;
}
