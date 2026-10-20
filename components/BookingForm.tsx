"use client";

import { Children, cloneElement, isValidElement, useEffect, useId, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { AlertTriangle, Check, ChevronLeft, FileDown, Plus, RotateCcw, Save } from "lucide-react";
import {
  addDays,
  calculatePrice,
  formatINR,
  formatUnitSummary,
  nightsBetween,
  reverseRate,
} from "@/lib/domain";
import { getBrowserSupabase } from "@/lib/supabase/client";
import { BookingConfirmationDialog } from "@/components/BookingConfirmationDialog";
import { DateInput } from "@/components/DateInput";

type Unit = { id: string; code: string; unit_type: string };
type Agent = { id: string; name: string };

function createInitialForm(initial?: { checkin?: string; checkout?: string }) {
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const iso = (date: Date) => date.toISOString().slice(0, 10);

  const defaultCheckin = validIsoDate(initial?.checkin) ? initial!.checkin! : iso(tomorrow);
  const requestedCheckout = validIsoDate(initial?.checkout) ? initial!.checkout! : "";
  const defaultCheckout =
    requestedCheckout && nightsBetween(defaultCheckin, requestedCheckout) > 0
      ? requestedCheckout
      : addDays(defaultCheckin, 1);

  return {
    guestName: "",
    phone: "",
    city: "",
    category: "family",
    checkin: defaultCheckin,
    checkout: defaultCheckout,
    nights: Math.max(1, nightsBetween(defaultCheckin, defaultCheckout)),
    adults: 2,
    children: 0,
    pricingType: "custom",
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
    sendWhatsapp: true,
  };
}

export function BookingForm({
  units,
  agents,
  initial,
}: {
  units: Unit[];
  agents: Agent[];
  initial?: { checkin?: string; checkout?: string; unit?: string };
}) {
  const router = useRouter();
  const [form, setForm] = useState(() => createInitialForm(initial));
  const [selectedUnits, setSelectedUnits] = useState<string[]>(() =>
    initial?.unit && units.some((unit) => unit.code === initial.unit) ? [initial.unit] : [],
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [mixWarning, setMixWarning] = useState(false);
  const [mixReason, setMixReason] = useState("");
  const [showRateBreakdown, setShowRateBreakdown] = useState(false);
  const [showPaymentDetails, setShowPaymentDetails] = useState(false);
  const [savedBooking, setSavedBooking] = useState<{ id: string; reference: string } | null>(null);
  const [confirmationPromptOpen, setConfirmationPromptOpen] = useState(false);
  const [unavailableUnitIds, setUnavailableUnitIds] = useState<Set<string>>(new Set());
  const [availabilityLoading, setAvailabilityLoading] = useState(true);
  const [availabilityError, setAvailabilityError] = useState("");

  const guests = form.adults + form.children;
  const multiplier = form.pricingType === "per_room" ? selectedUnits.length : guests;
  const balance = form.total - form.initialPayment;
  const commissionBalance = form.commissionFixed - form.commissionPaid;
  const fullPropertyAvailable = unavailableUnitIds.size === 0;

  useEffect(() => {
    let active = true;
    const datesValid =
      validIsoDate(form.checkin) &&
      validIsoDate(form.checkout) &&
      nightsBetween(form.checkin, form.checkout) >= 1;
    const timer = window.setTimeout(async () => {
      if (!datesValid) {
        setUnavailableUnitIds(new Set());
        setAvailabilityLoading(false);
        return;
      }
      setAvailabilityLoading(true);
      setAvailabilityError("");
      const supabase = getBrowserSupabase();
      if (!supabase) {
        if (active) {
          setAvailabilityLoading(false);
          setAvailabilityError("Availability could not be checked.");
        }
        return;
      }
      const { data, error: availabilityQueryError } = await supabase
        .from("booking_units")
        .select("unit_id")
        .lt("checkin_date", form.checkout)
        .gt("checkout_date", form.checkin)
        .in("status", ["confirmed", "blocked", "checked_in"]);
      if (!active) return;
      setAvailabilityLoading(false);
      if (availabilityQueryError) {
        setUnavailableUnitIds(new Set());
        setAvailabilityError("Availability could not be checked. Booking conflicts will still be prevented when saving.");
        return;
      }
      const occupiedIds = new Set<string>((data ?? []).map((row: { unit_id: string }) => row.unit_id));
      setUnavailableUnitIds(occupiedIds);
      const unavailableCodes = new Set(
        units.filter((unit) => occupiedIds.has(unit.id)).map((unit) => unit.code),
      );
      setSelectedUnits((current) => {
        const next = current.filter((code) => !unavailableCodes.has(code));
        if (next.length !== current.length) {
          setForm((existing) => ({
            ...existing,
            total:
              existing.pricingType === "per_room" && existing.rate > 0
                ? existing.rate * next.length * existing.nights
                : existing.total,
          }));
        }
        return next;
      });
    }, datesValid ? 180 : 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [form.checkin, form.checkout, units]);

  function set<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function resetForm() {
    setForm(createInitialForm());
    setSelectedUnits([]);
    setAvailabilityLoading(true);
    setError("");
    setMixWarning(false);
    setMixReason("");
    setShowRateBreakdown(false);
    setShowPaymentDetails(false);
  }

  function enableRateBreakdown() {
    setShowRateBreakdown(true);
    setForm((current) => ({ ...current, pricingType: "per_room", rate: 0 }));
  }

  function removeRateBreakdown() {
    setShowRateBreakdown(false);
    setForm((current) => ({ ...current, pricingType: "custom", rate: 0 }));
  }

  function updateStay(key: "checkin" | "checkout" | "nights", value: string | number) {
    setAvailabilityLoading(true);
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
    const unit = units.find((candidate) => candidate.code === code);
    if (!unit || unavailableUnitIds.has(unit.id) || availabilityLoading) return;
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
      pricing_multiplier: form.pricingType === "custom" ? 1 : form.pricingType === "per_room" ? selectedUnits.length : Math.max(guests, 1),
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
      whatsapp_automation_enabled: form.sendWhatsapp,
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
    void fetch("/api/notifications/dispatch", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ bookingId: created.id }),
      keepalive: true,
    }).catch(() => undefined);
    if (form.sendWhatsapp) {
      void fetch("/api/whatsapp/dispatch", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ bookingId: created.id }),
        keepalive: true,
      }).catch(() => undefined);
    }
    resetForm();
    setSavedBooking({ id: created.id, reference: created.reference });
    setConfirmationPromptOpen(true);
    router.prefetch(`/bookings/${created.id}`);
    router.refresh();
    window.scrollTo({ top: 0, behavior: "smooth" });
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

      {savedBooking && (
        <div className="notice notice-success booking-saved-notice" role="status">
          <Check size={19} />
          <div>
            <strong>{savedBooking.reference} saved. The form is ready for the next booking.</strong>
            <span className="booking-saved-actions">
              <button type="button" onClick={() => setConfirmationPromptOpen(true)}><FileDown size={16} /> Get confirmation</button>
              <Link href={`/bookings/${savedBooking.id}`}>Open saved booking</Link>
            </span>
          </div>
        </div>
      )}

      <nav className="booking-section-nav" aria-label="Jump to booking section">
        {[
          ["guest", "Guest"], ["stay", "Stay"], ["units", "Units"],
          ["pricing", "Pricing"], ["source", "Source"], ["notes", "Notes"],
        ].map(([id, title], index) => (
          <a href={`#booking-${id}`} key={id}><span aria-hidden="true">{index + 1}</span>{title}</a>
        ))}
      </nav>
      <p className="booking-form-guidance">Fields marked * are required. All amounts are in INR.</p>

      <div className="detail-grid booking-entry-layout">
        <form className="form-card booking-form" aria-busy={submitting} onSubmit={(event) => { event.preventDefault(); submit(false); }}>
          <section className="form-section" id="booking-guest" tabIndex={-1} aria-labelledby="booking-guest-heading">
            <div className="form-section-heading"><h3 id="booking-guest-heading"><span className="section-number">1</span>Guest details</h3><p>Who is staying and how to reach them.</p></div>
            <div className="form-grid">
              <Field label="Guest name" required><input value={form.guestName} onChange={(e) => set("guestName", e.target.value)} autoComplete="name" placeholder="Full name" /></Field>
              <Field label="Phone" required><input value={form.phone} onChange={(e) => set("phone", e.target.value)} inputMode="tel" autoComplete="tel" placeholder="+91…" /></Field>
              <Field label="City"><input value={form.city} onChange={(e) => set("city", e.target.value)} autoComplete="address-level2" placeholder="Optional" /></Field>
              <Field label="Guest category" required>
                <select value={form.category} onChange={(e) => set("category", e.target.value)}>
                  <option value="family">Family</option><option value="bachelors">Bachelors</option>
                  <option value="couple">Couple</option><option value="group">Group</option><option value="corporate">Corporate</option>
                </select>
              </Field>
            </div>
          </section>

          <section className="form-section" id="booking-stay" tabIndex={-1} aria-labelledby="booking-stay-heading">
            <div className="form-section-heading"><h3 id="booking-stay-heading"><span className="section-number">2</span>Stay details</h3><p>Choose dates and the number of guests.</p></div>
            <div className="form-grid three booking-stay-grid">
              <Field label="Check-in" required className="booking-date-field"><DateInput ariaLabel="Check-in date" required value={form.checkin} onChange={(value) => updateStay("checkin", value)} /></Field>
              <Field label="Nights" required><input type="number" inputMode="numeric" min="1" max="90" value={form.nights} onChange={(e) => updateStay("nights", Number(e.target.value))} /></Field>
              <Field label="Check-out" required className="booking-date-field"><DateInput ariaLabel="Check-out date" required value={form.checkout} onChange={(value) => updateStay("checkout", value)} /></Field>
              <Field label="Adults"><input type="number" inputMode="numeric" min="0" value={form.adults} onChange={(e) => set("adults", Number(e.target.value))} /></Field>
              <Field label="Children"><input type="number" inputMode="numeric" min="0" value={form.children} onChange={(e) => set("children", Number(e.target.value))} /></Field>
              <Field label="Total guests"><input readOnly value={guests} /></Field>
            </div>
          </section>

          <section className="form-section" id="booking-units" tabIndex={-1} aria-labelledby="booking-units-heading">
            <div className="form-section-heading">
              <h3 id="booking-units-heading"><span className="section-number">3</span>Unit selection</h3>
              <p>
                {availabilityLoading ? "Checking availability…" : unavailableUnitIds.size ? `${unavailableUnitIds.size} unit${unavailableUnitIds.size === 1 ? " is" : "s are"} sold for these dates.` : "All units are available."}
              </p>
            </div>
            <button
              type="button"
              className="button button-secondary"
              disabled={availabilityLoading || !fullPropertyAvailable}
              onClick={() => setSelectedUnits(selectedUnits.length === units.length ? [] : units.map((unit) => unit.code))}
              title={!fullPropertyAvailable ? "Full property cannot be selected because one or more units are sold for these dates." : undefined}
            >
              <Check size={17} /> {!fullPropertyAvailable ? "Full property unavailable" : selectedUnits.length === units.length ? "Clear full property" : "Select full property"}
            </button>
            {availabilityError && <p className="field-error" role="status">{availabilityError}</p>}
            <div className="unit-selector" style={{ marginTop: 12 }}>
              {units.map((unit) => {
                const unavailable = unavailableUnitIds.has(unit.id);
                return (
                <div className={`unit-option${unavailable ? " is-unavailable" : ""}`} key={unit.id}>
                  <input id={`unit-${unit.id}`} type="checkbox" checked={selectedUnits.includes(unit.code)} disabled={unavailable || availabilityLoading} onChange={() => toggleUnit(unit.code)} />
                  <label htmlFor={`unit-${unit.id}`}>
                    {unit.code}
                    <small>{unavailable ? "Sold for selected dates" : unit.unit_type}</small>
                  </label>
                </div>
              )})}
            </div>
          </section>

          <section className="form-section" id="booking-pricing" tabIndex={-1} aria-labelledby="booking-pricing-heading">
            <div className="form-section-heading"><h3 id="booking-pricing-heading"><span className="section-number">4</span>Pricing & payments</h3><p>Enter the agreed total and the advance already received.</p></div>
            <div className="form-grid three booking-price-grid">
              <Field label="Total amount" required><input type="number" inputMode="decimal" min="0" value={form.total || ""} placeholder="0" onChange={(e) => updateTotal(e.target.value === "" ? 0 : Number(e.target.value))} /></Field>
              <Field label="Advance received"><input type="number" inputMode="decimal" min="0" value={form.initialPayment || ""} placeholder="0" onChange={(e) => set("initialPayment", e.target.value === "" ? 0 : Number(e.target.value))} /><span className="field-help">Treated as online unless details are added.</span></Field>
              <Field label="Breakfast">
                <select value={form.breakfast} onChange={(e) => set("breakfast", e.target.value)}>
                  <option value="included">Included</option><option value="not_included">Not included</option>
                </select>
              </Field>
              {showRateBreakdown && (
                <>
                  <Field label="Rate basis">
                    <select value={form.pricingType} onChange={(e) => set("pricingType", e.target.value)}>
                      <option value="per_room">Per room</option><option value="per_person">Per guest</option>
                    </select>
                  </Field>
                  <Field label={form.pricingType === "per_room" ? "Rate / room / night" : "Rate / guest / night"}><input type="number" inputMode="decimal" min="0" value={form.rate} onChange={(e) => updateRate(Number(e.target.value))} /></Field>
                </>
              )}
              {showPaymentDetails && (
                <Field label="Payment mode">
                  <select value={form.paymentMode} onChange={(e) => set("paymentMode", e.target.value)}>
                    <option value="upi">Online / UPI</option><option value="bank_transfer">Bank transfer</option><option value="card">Card</option><option value="cash">Cash</option><option value="other">Other</option>
                  </select>
                </Field>
              )}
            </div>
            <div className="optional-field-actions">
              {showRateBreakdown ? (
                <button type="button" className="text-button" onClick={removeRateBreakdown}>Remove rate breakdown</button>
              ) : (
                <button type="button" className="text-button" onClick={enableRateBreakdown}><Plus size={15} /> Add rate breakdown</button>
              )}
              {showPaymentDetails ? (
                <button type="button" className="text-button" onClick={() => { setShowPaymentDetails(false); set("paymentMode", "upi"); }}>Remove payment details</button>
              ) : (
                <button type="button" className="text-button" onClick={() => setShowPaymentDetails(true)}><Plus size={15} /> Add payment details</button>
              )}
            </div>
          </section>

          <section className="form-section" id="booking-source" tabIndex={-1} aria-labelledby="booking-source-heading">
            <div className="form-section-heading"><h3 id="booking-source-heading"><span className="section-number">5</span>Source & commission</h3><p>Direct booking or agent referral.</p></div>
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
                  <Field label="Commission fixed"><input type="number" inputMode="decimal" min="0" value={form.commissionFixed} onChange={(e) => set("commissionFixed", Number(e.target.value))} /></Field>
                  <Field label="Commission paid now"><input type="number" inputMode="decimal" min="0" max={form.commissionFixed} value={form.commissionPaid} onChange={(e) => set("commissionPaid", Number(e.target.value))} /></Field>
                </>
              )}
            </div>
          </section>

          <section className="form-section" id="booking-notes" tabIndex={-1} aria-labelledby="booking-notes-heading">
            <div className="form-section-heading"><h3 id="booking-notes-heading"><span className="section-number">6</span>Notes & status</h3><p>Confirm the stay or place a temporary hold.</p></div>
            <div className="form-grid">
              <Field label="Initial status">
                <select value={form.status} onChange={(e) => set("status", e.target.value)}>
                  <option value="confirmed">Confirmed</option><option value="blocked">Blocked</option>
                </select>
              </Field>
              {form.status === "blocked" && <Field label="Block duration"><select value={form.blockType} onChange={(e) => set("blockType", e.target.value)}><option value="24_hours">24 hours</option><option value="3_days">3 days</option></select></Field>}
              <Field label="Notes" className="span-2"><textarea value={form.notes} onChange={(e) => set("notes", e.target.value)} placeholder="Special requests, caretaker notes or internal context" /></Field>
            </div>
            <details className="booking-advanced-options">
              <summary>Testing & automation options</summary>
              <label className="booking-automation-option">
                <input
                  type="checkbox"
                  checked={form.sendWhatsapp}
                  onChange={(event) => set("sendWhatsapp", event.target.checked)}
                />
                <span>
                  <strong>Send automatic WhatsApp messages</strong>
                  <small>
                    Leave this checked for real bookings. Uncheck only while testing—no confirmation or
                    pre-arrival reminder will be queued.
                  </small>
                </span>
              </label>
            </details>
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
          <div className="form-actions booking-form-actions">
            {mixWarning ? (
              <button type="button" className="button button-primary booking-form-primary-action" disabled={submitting} onClick={() => submit(true)}><AlertTriangle size={18} /> Confirm exception & save</button>
            ) : (
              <button className="button button-primary booking-form-primary-action" disabled={submitting}><Save size={18} /> {submitting ? "Saving…" : "Save booking"}</button>
            )}
            <Link href="/bookings" className="button button-secondary">Cancel</Link>
            <button type="button" className="button button-secondary" disabled={submitting} onClick={() => { resetForm(); setSavedBooking(null); window.scrollTo({ top: 0, behavior: "smooth" }); }}><RotateCcw size={17} /> Clear form</button>
          </div>
        </form>

        <aside className="stack">
          <div className="content-card form-summary">
            <p className="eyebrow">Live booking summary</p>
            <h3>{form.guestName || "New guest"}</h3>
            <dl className="detail-list">
              <Detail label="Stay" value={`${form.nights} night${form.nights === 1 ? "" : "s"}`} />
              <Detail label="Units" value={formatUnitSummary(selectedUnits) || "None selected"} />
              <Detail label="Guests" value={`${guests}`} />
              {showRateBreakdown && <Detail label="Rate basis" value={`${form.pricingType === "per_room" ? "per room" : "per guest"} · ${multiplier}×`} />}
              <Detail label="Advance" value={formatINR(form.initialPayment)} />
              <Detail label="Guest balance" value={formatINR(balance)} />
              {form.source === "agent" && <Detail label="Commission balance" value={formatINR(commissionBalance)} />}
            </dl>
            <div className="summary-total">{formatINR(form.total)}</div>
            <span className="field-help">Agreed booking total</span>
          </div>
        </aside>
      </div>

      {savedBooking && confirmationPromptOpen && (
        <BookingConfirmationDialog
          booking={savedBooking}
          onClose={() => setConfirmationPromptOpen(false)}
        />
      )}
    </div>
  );
}

function validIsoDate(value?: string) {
  return Boolean(value && /^\d{4}-\d{2}-\d{2}$/.test(value));
}

function Field({ label, required, children, className = "" }: { label: string; required?: boolean; children: React.ReactNode; className?: string }) {
  const generatedId = useId();
  const childArray = Children.toArray(children);
  const controlIndex = childArray.findIndex(
    (child) => isValidElement(child) && typeof child.type === "string" && ["input", "select", "textarea"].includes(child.type),
  );
  const control = childArray[controlIndex];
  const controlId = isValidElement<{ id?: string }>(control) ? control.props.id || generatedId : "";
  const labelledChildren = childArray.map((child, index) => {
    if (index === controlIndex && isValidElement<{ id?: string }>(child)) {
      return cloneElement(child, { id: child.props.id || controlId });
    }
    return child;
  });
  return (
    <div className={`field ${className}`}>
      {controlId
        ? <label htmlFor={controlId}>{label}{required ? " *" : ""}</label>
        : <span className="field-label">{label}{required ? " *" : ""}</span>}
      {labelledChildren}
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return <div className="detail-item"><dt>{label}</dt><dd>{value}</dd></div>;
}
