import { notFound } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { RecordTableRow } from "@/components/RecordTableRow";
import { StatusBadge } from "@/app/page";
import { requireProfile } from "@/lib/auth";
import { commissionStatus, formatDate, formatDateTime, formatINR } from "@/lib/domain";

export const dynamic = "force-dynamic";

export default async function AgentDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, profile } = await requireProfile();
  const [agentResult, bookingsResult, paymentsResult] = await Promise.all([
    supabase.from("agent_rollups").select("*").eq("id", id).maybeSingle(),
    supabase.from("bookings").select("id, reference, guest_name, checkin_date, status, total_amount, commission_fixed").eq("agent_id", id).order("checkin_date", { ascending: false }),
    supabase.from("commission_payment_transactions").select("*").eq("agent_id", id).order("paid_at", { ascending: false }),
  ]);
  const agent = agentResult.data;
  if (!agent) notFound();
  return (
    <AppShell profile={profile}>
      <div className="page-heading"><div><p className="eyebrow">Agent statement</p><h2>{agent.name}</h2><p className="muted">{agent.phone || ""} {agent.email || ""}</p></div><a className="button button-secondary" href={`/api/exports/agents/${id}`}>Download statement</a></div>
      <section className="metric-grid report-metrics"><Report label="Bookings" value={agent.bookings_count} /><Report label="Commission earned" value={formatINR(agent.earned)} /><Report label="Paid" value={formatINR(agent.paid)} /><Report label="Outstanding" value={formatINR(agent.outstanding)} /><Report label="Status" value={commissionStatus(Number(agent.earned), Number(agent.paid))} /></section>
      <div className="dashboard-grid">
        <section className="panel"><div className="panel-heading"><div><p className="eyebrow">Related stays</p><h3>Bookings</h3></div></div><div className="data-table-wrap" style={{ border: 0 }}><table className="data-table mobile-card-table"><thead><tr><th>Reference</th><th>Guest</th><th>Check-in</th><th>Status</th><th>Commission</th></tr></thead><tbody>{(bookingsResult.data ?? []).map((booking) => <RecordTableRow key={booking.id} href={`/bookings/${booking.id}`} label={`Open booking ${booking.reference} for ${booking.guest_name}`}><td data-label="Reference"><strong className="table-primary">{booking.reference}</strong></td><td data-label="Guest">{booking.guest_name}</td><td data-label="Check-in">{formatDate(booking.checkin_date)}</td><td data-label="Status"><StatusBadge status={booking.status} /></td><td data-label="Commission">{formatINR(booking.commission_fixed)}</td></RecordTableRow>)}</tbody></table></div></section>
        <section className="panel"><div className="panel-heading"><div><p className="eyebrow">Immutable ledger</p><h3>Payments</h3></div></div><div className="timeline" style={{ padding: 18 }}>{(paymentsResult.data ?? []).map((payment) => <div className="timeline-row" key={payment.id}><div className="timeline-dot" /><div><strong>{formatINR(payment.amount)}</strong><span>{formatDateTime(payment.paid_at)} · {payment.payment_mode.replace("_", " ")}</span></div></div>)}</div></section>
      </div>
    </AppShell>
  );
}

function Report({ label, value }: { label: string; value: string | number }) {
  return <div className="metric-card"><span style={{ marginTop: 0 }}>{label}</span><strong className="metric-compact">{value}</strong></div>;
}
