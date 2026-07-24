import { formatDateTime } from "@/lib/domain";
import { AppShell } from "@/components/AppShell";
import { AdminConsole } from "@/components/AdminConsole";
import { requireProfile } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const { supabase, profile } = await requireProfile(["owner_admin"]);
  const [usersResult, auditResult, jobsResult, alertsResult] = await Promise.all([
    supabase.from("approved_users").select("*").order("email"),
    supabase.from("audit_events").select("*").order("created_at", { ascending: false }).limit(30),
    supabase.from("scheduled_job_runs").select("*").order("started_at", { ascending: false }).limit(10),
    supabase.from("operational_alerts").select("*").eq("is_resolved", false).order("created_at", { ascending: false }).limit(10),
  ]);

  return (
    <AppShell profile={profile}>
      <div className="page-heading">
        <div><p className="eyebrow">Security & operations</p><h2>Administration</h2><p className="muted">Access controls, privacy-safe sharing, system jobs, and immutable audit history.</p></div>
      </div>
      <AdminConsole users={usersResult.data ?? []} />

      <div className="dashboard-grid" style={{ marginTop: 20 }}>
        <section className="panel">
          <div className="panel-heading"><div><p className="eyebrow">Automation</p><h3>Scheduled jobs</h3></div></div>
          <div className="timeline panel-body">
            {(jobsResult.data ?? []).map((job) => <div className="timeline-row" key={job.id}><div className={`timeline-dot ${job.status === "failed" ? "danger" : ""}`} /><div><strong>{job.job_name} · {job.status}</strong><span>{formatDateTime(job.started_at)} · {job.processed_count} processed</span></div></div>)}
            {!(jobsResult.data ?? []).length && <div className="empty-state"><strong>No job runs yet</strong><span>The hourly block-expiry job will appear after deployment.</span></div>}
          </div>
        </section>
        <section className="panel">
          <div className="panel-heading"><div><p className="eyebrow">Attention</p><h3>Operational alerts</h3></div></div>
          <div className="timeline panel-body">
            {(alertsResult.data ?? []).map((alert) => <div className="timeline-row" key={alert.id}><div className="timeline-dot danger" /><div><strong>{alert.title}</strong><span>{alert.message}</span></div></div>)}
            {!(alertsResult.data ?? []).length && <div className="empty-state"><strong>No unresolved alerts</strong><span>Operations are clear.</span></div>}
          </div>
        </section>
      </div>

      <section className="panel" style={{ marginTop: 20 }}>
        <div className="panel-heading"><div><p className="eyebrow">Immutable history</p><h3>Recent audit events</h3></div></div>
        <div className="data-table-wrap borderless-table">
          <table className="data-table mobile-card-table audit-table"><thead><tr><th>When</th><th>Actor</th><th>Entity</th><th>Action</th><th>Reason</th></tr></thead><tbody>
            {(auditResult.data ?? []).map((event) => <tr key={event.id}><td data-label="When">{formatDateTime(event.created_at)}</td><td data-label="Actor">{event.actor_email || "System"}</td><td data-label="Entity">{event.entity_type} · {event.entity_id}</td><td data-label="Action">{event.action.replaceAll("_", " ")}</td><td data-label="Reason">{event.reason || "—"}</td></tr>)}
          </tbody></table>
        </div>
      </section>
    </AppShell>
  );
}
