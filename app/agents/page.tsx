import Link from "next/link";
import { Plus, Search } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { requireProfile } from "@/lib/auth";
import { commissionStatus, formatINR } from "@/lib/domain";

export const dynamic = "force-dynamic";

export default async function AgentsPage() {
  const { supabase, profile } = await requireProfile();
  const { data: agents } = await supabase.from("agent_rollups").select("*").order("name");
  return (
    <AppShell profile={profile}>
      <div className="page-heading">
        <div><p className="eyebrow">Referrals & settlement</p><h2>Agents</h2><p className="muted">Every total is scoped to the individual agent.</p></div>
        {profile.role !== "owner_viewer" && <Link href="/agents/new" className="button button-primary"><Plus size={18} /> Add agent</Link>}
      </div>
      <div className="toolbar"><label className="search-field"><Search size={18} /><input placeholder="Search agent name, phone or email" /></label></div>
      <div className="data-table-wrap">
        <table className="data-table"><thead><tr><th>Agent</th><th>Bookings</th><th>Earned</th><th>Paid</th><th>Outstanding</th><th>Status</th></tr></thead>
          <tbody>{(agents ?? []).map((agent) => <tr key={agent.id}>
            <td><Link className="table-primary" href={`/agents/${agent.id}`}>{agent.name}</Link><br /><span className="muted">{agent.phone || agent.email || "No contact added"}</span></td>
            <td>{agent.bookings_count}</td><td className="money">{formatINR(agent.earned)}</td><td className="money">{formatINR(agent.paid)}</td>
            <td className="money money-strong">{formatINR(agent.outstanding)}</td><td><span className={`status-badge ${Number(agent.outstanding) <= 0 ? "status-confirmed" : Number(agent.paid) > 0 ? "status-blocked" : "status-cancelled"}`}>{commissionStatus(Number(agent.earned), Number(agent.paid))}</span></td>
          </tr>)}
          {!(agents ?? []).length && <tr><td colSpan={6}><div className="empty-state"><strong>No agents yet</strong><span>Create one here or while entering an agent booking.</span></div></td></tr>}
          </tbody>
        </table>
      </div>
    </AppShell>
  );
}
