import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, FileClock, Pencil } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { BookingActions } from "@/components/BookingActions";
import {
  WhatsAppDeliveryCard,
  type WhatsAppMessage,
} from "@/components/WhatsAppDeliveryCard";
import { StatusBadge } from "@/app/page";
import { requireProfile } from "@/lib/auth";
import {
  commissionStatus,
  formatDate,
  formatDateTime,
  formatINR,
  formatUnitSummaryWithRooms,
  latestReversibleGuestPayment,
  paymentBalance,
  paymentDirectionLabel,
} from "@/lib/domain";

export const dynamic = "force-dynamic";

export default async function BookingDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, profile } = await requireProfile();
  const [
    bookingResult,
    paymentsResult,
    commissionResult,
    statusesResult,
    confirmationsResult,
    whatsappResult,
    automationResult,
  ] = await Promise.all([
    supabase
      .from("bookings")
      .select("*, agents(id, name, phone, email), booking_units(units(id, code, unit_type))")
      .eq("id", id)
      .maybeSingle(),
    supabase.from("guest_payment_transactions").select("*").eq("booking_id", id).order("paid_at"),
    supabase.from("commission_payment_transactions").select("*").eq("booking_id", id).order("paid_at"),
    supabase.from("booking_status_events").select("*").eq("booking_id", id).order("created_at", { ascending: false }),
    supabase.from("confirmation_versions").select("*").eq("booking_id", id).order("version_number", { ascending: false }),
    supabase
      .from("whatsapp_messages")
      .select("id, booking_id, kind, status, scheduled_for, sent_at, delivered_at, read_at, last_error, attempt_count")
      .eq("booking_id", id)
      .order("created_at"),
    supabase.from("resort_settings").select("auto_stay_status, auto_guest_payment").eq("id", true).single(),
  ]);
  const booking = bookingResult.data;
  if (!booking) notFound();

  const unitCodes =
    booking.booking_units?.map((item: { units?: { code?: string } | null }) => item.units?.code).filter(Boolean) ?? [];
  const payments = paymentsResult.data ?? [];
  const reversedPaymentIds = new Set(
    payments.filter((payment) => payment.direction === "reversal" && payment.reference).map((payment) => payment.reference),
  );
  const activePayments = payments.filter(
    (payment) => payment.direction !== "reversal" && !reversedPaymentIds.has(payment.id),
  );
  const financials = paymentBalance(Number(booking.total_amount), payments);
  const reversiblePayment = latestReversibleGuestPayment(payments);
  const commissionPaid = (commissionResult.data ?? []).reduce((sum, payment) => sum + Number(payment.amount), 0);
  const outstandingCommission = Math.max(0, Number(booking.commission_fixed) - commissionPaid);
  const canEdit = profile.role !== "owner_viewer";
  const canDelete = profile.role === "owner_admin";

  return (
    <AppShell profile={profile}>
      <div className="booking-detail-page">
      <div className="page-heading booking-detail-heading">
        <div className="booking-detail-heading-main">
          <Link href="/bookings" className="eyebrow" style={{ display: "inline-flex", gap: 4, alignItems: "center" }}><ChevronLeft size={14} /> Back to bookings</Link>
          <div className="booking-detail-reference-line">
            <h2>{booking.guest_name}</h2>
            <StatusBadge status={booking.status} />
          </div>
          <div className="booking-detail-meta-line">
            <p className="muted booking-reference">{booking.reference}</p>
            {canEdit && <Link className="button button-secondary booking-detail-edit" href={`/bookings/${id}/edit`}><Pencil size={17} /><span>Edit</span></Link>}
          </div>
        </div>
      </div>

      <section className="reservation-overview" aria-label="Stay and payment overview">
        <div className="reservation-dates">
          <div><span>Check-in</span><strong>{formatDate(booking.checkin_date)}</strong><small>From 2:00 PM</small></div>
          <div><span>Check-out</span><strong>{formatDate(booking.checkout_date)}</strong><small>By 11:00 AM</small></div>
          <p>{booking.nights} night{booking.nights === 1 ? "" : "s"}<span>{formatUnitSummaryWithRooms(unitCodes)}</span></p>
        </div>
        <dl className="reservation-money">
          <div><dt>{financials.discounted > 0 || financials.refunded > 0 ? "Adjusted total" : "Total"}</dt><dd>{formatINR(financials.payable)}</dd></div>
          <div><dt>Net received</dt><dd>{formatINR(financials.collected)}</dd></div>
          <div className="reservation-balance"><dt>Balance due</dt><dd>{formatINR(financials.balance)}</dd></div>
        </dl>
      </section>

      <BookingActions
        bookingId={id}
        bookingReference={booking.reference}
        status={booking.status}
        agentId={booking.agent_id}
        agentName={booking.agents?.name}
        guestBalance={financials.balance}
        commissionBalance={outstandingCommission}
        reversiblePaymentId={reversiblePayment?.id}
        reversiblePaymentAmount={Number(reversiblePayment?.amount ?? 0)}
        canEdit={canEdit}
        canDelete={canDelete}
        hasConfirmation={(confirmationsResult.data ?? []).length > 0}
        autoStayStatus={automationResult.data?.auto_stay_status ?? false}
        autoGuestPayment={automationResult.data?.auto_guest_payment ?? false}
      />

      <div className="detail-grid" style={{ marginTop: 18 }}>
        <div className="stack">
          <section className="content-card">
            <h3>Guest details</h3>
            <dl className="detail-list">
              <Detail label="Phone" value={booking.phone_display} />
              <Detail label="City" value={booking.city || "—"} />
              <Detail label="Category" value={title(booking.category)} />
              <Detail label="Guests" value={`${booking.adults + booking.children} (${booking.adults} adults, ${booking.children} children)`} />
              <Detail label="Breakfast" value={title(booking.breakfast)} />
            </dl>
          </section>

          <section className="content-card">
            <p className="card-label">Guest payment timeline</p>
            <h3>Transactions</h3>
            {activePayments.length ? (
              <div className="timeline">
                {activePayments.map((payment) => (
                  <div className="timeline-row" key={payment.id}>
                    <div className={`timeline-dot ${["refund", "reversal"].includes(payment.direction) ? "danger" : ""}`} />
                    <div><strong>{paymentDirectionLabel(payment.direction)} · {title(payment.payment_mode)}</strong><span>{formatDateTime(payment.paid_at)}{payment.note ? ` · ${payment.note}` : ""}</span></div>
                    <b className="money">{payment.direction === "payment" ? "+" : "−"}{formatINR(payment.amount)}</b>
                  </div>
                ))}
              </div>
            ) : <div className="empty-state" style={{ minHeight: 120 }}><strong>No active payments recorded</strong><span>Use Record guest payment to add the first transaction.</span></div>}
            {payments.length !== activePayments.length && (
              <details className="ledger-audit">
                <summary>View complete audit ledger ({payments.length} entries)</summary>
                <div className="timeline">
                  {payments.map((payment) => (
                    <div className="timeline-row" key={`audit-${payment.id}`}>
                      <div className={`timeline-dot ${["refund", "reversal"].includes(payment.direction) ? "danger" : ""}`} />
                      <div><strong>{paymentDirectionLabel(payment.direction)} · {title(payment.payment_mode)}</strong><span>{formatDateTime(payment.paid_at)}{payment.note ? ` · ${payment.note}` : ""}</span></div>
                      <b className="money">{payment.direction === "payment" ? "+" : "−"}{formatINR(payment.amount)}</b>
                    </div>
                  ))}
                </div>
              </details>
            )}
          </section>

          <section className="content-card">
            <p className="card-label">Status & audit history</p>
            <h3>Booking events</h3>
            <p className="booking-created muted">Created {formatDateTime(booking.created_at)}</p>
            <div className="timeline">
              {(statusesResult.data ?? []).map((event) => (
                <div className="timeline-row" key={event.id}>
                  <div className="timeline-dot" />
                  <div><strong>{event.old_status ? `${title(event.old_status)} → ` : ""}{title(event.new_status)}</strong><span>{formatDateTime(event.created_at)}{event.reason ? ` · ${event.reason}` : ""}</span></div>
                </div>
              ))}
            </div>
          </section>
        </div>

        <aside className="stack">
          <WhatsAppDeliveryCard
            bookingId={id}
            initialMessages={(whatsappResult.data ?? []) as WhatsAppMessage[]}
            canEdit={canEdit}
            automationEnabled={booking.whatsapp_automation_enabled !== false}
          />

          <section className="content-card">
            <p className="card-label">Booking money</p>
            <h3>Financial summary</h3>
            <div className="summary-total">{formatINR(financials.payable)}</div>
            <dl className="detail-list">
              <Detail label="Original agreed total" value={formatINR(booking.total_amount)} />
              {booking.pricing_type !== "custom" && <Detail label="Rate basis" value={booking.pricing_type === "per_room" ? "Per room" : "Per guest"} />}
              {booking.pricing_type !== "custom" && booking.rate_amount ? <Detail label="Rate" value={formatINR(booking.rate_amount)} /> : null}
              <Detail label="Net collected" value={formatINR(financials.collected)} />
              {financials.refunded > 0 && <Detail label="Refunds" value={formatINR(financials.refunded)} />}
              {financials.discounted > 0 && <Detail label="Discounts" value={formatINR(financials.discounted)} />}
              <Detail label="Guest balance" value={formatINR(financials.balance)} strong />
            </dl>
          </section>

          <section className="content-card">
            <p className="card-label">Source & commission</p>
            <h3>{booking.source === "agent" ? booking.agents?.name : "Direct booking"}</h3>
            <dl className="detail-list">
              <Detail label="Commission fixed" value={formatINR(booking.commission_fixed)} />
              <Detail label="Commission paid" value={formatINR(commissionPaid)} />
              <Detail label="Outstanding" value={formatINR(outstandingCommission)} />
              <Detail label="Settlement status" value={commissionStatus(Number(booking.commission_fixed), commissionPaid)} />
            </dl>
          </section>

          <section className="content-card">
            <p className="card-label">Confirmations</p>
            <h3>Issued versions</h3>
            {(confirmationsResult.data ?? []).length ? (
              <div className="quick-actions" style={{ padding: "10px 0 0" }}>
                {(confirmationsResult.data ?? []).map((confirmation) => (
                  <a key={confirmation.id} href={`/api/bookings/${id}/confirmation?version=${confirmation.version_number}`} target="_blank" rel="noreferrer">
                    <FileClock size={19} /><span><b>Version {confirmation.version_number}</b><small>{confirmation.state === "current" ? "Current" : "Superseded"} · {formatDateTime(confirmation.generated_at)}</small></span>
                  </a>
                ))}
              </div>
            ) : <p className="muted" style={{ fontSize: ".74rem" }}>No official confirmation issued yet.</p>}
          </section>

          {booking.notes && <section className="content-card"><p className="card-label">Notes & special requests</p><p style={{ marginBottom: 0, whiteSpace: "pre-wrap", lineHeight: 1.6 }}>{booking.notes}</p></section>}
        </aside>
      </div>
      </div>
    </AppShell>
  );
}

function Detail({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return <div className="detail-item"><dt>{label}</dt><dd className={strong ? "money-strong" : ""}>{value}</dd></div>;
}

function title(value: string) {
  return value.replaceAll("_", " ").replace(/\b\w/g, (char) => char.toUpperCase());
}
