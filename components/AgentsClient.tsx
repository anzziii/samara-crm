"use client";
import { ModalLayer } from "@/components/ModalLayer";

import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, Plus, Search, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { AgentForm } from "@/components/AgentForm";
import { RecordTableRow } from "@/components/RecordTableRow";
import { commissionStatus, formatINR } from "@/lib/domain";

type AgentRollup = {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  bookings_count: number | string | null;
  earned: number | string | null;
  paid: number | string | null;
  outstanding: number | string | null;
};

export function AgentsClient({ agents, canEdit }: { agents: AgentRollup[]; canEdit: boolean }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [agentModalOpen, setAgentModalOpen] = useState(false);
  const [saved, setSaved] = useState(false);

  const filteredAgents = useMemo(() => {
    const search = query.trim().toLowerCase();
    if (!search) return agents;
    return agents.filter((agent) =>
      [agent.name, agent.phone, agent.email].some((value) => value?.toLowerCase().includes(search)),
    );
  }, [agents, query]);

  useEffect(() => {
    if (!agentModalOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && agentModalOpen) setAgentModalOpen(false);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [agentModalOpen]);

  function handleSaved() {
    setAgentModalOpen(false);
    setSaved(true);
    router.refresh();
  }

  return (
    <>
      <div className="page-heading">
        <div><p className="eyebrow">Referrals & settlement</p><h2>Agents</h2><p className="muted">Every total is scoped to the individual agent.</p></div>
        {canEdit && <button type="button" className="button button-primary" onClick={() => { setSaved(false); setAgentModalOpen(true); }}><Plus size={18} /> Add agent</button>}
      </div>

      {saved && (
        <div className="notice notice-success" role="status">
          <CheckCircle2 size={18} /> Agent saved successfully.
        </div>
      )}

      <div className="toolbar">
        <label className="search-field">
          <Search size={18} />
          <input
            aria-label="Search agents"
            placeholder="Search agent name, phone or email"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
      </div>
      <div className="data-table-wrap">
        <table className="data-table mobile-card-table agents-table"><thead><tr><th>Agent</th><th>Bookings</th><th>Earned</th><th>Paid</th><th>Outstanding</th><th>Status</th></tr></thead>
          <tbody>{filteredAgents.map((agent) => <RecordTableRow key={agent.id} href={`/agents/${agent.id}`} label={`Open agent ${agent.name}`}>
            <td data-label="Agent"><strong className="table-primary">{agent.name}</strong><br /><span className="muted">{agent.phone || agent.email || "No contact added"}</span></td>
            <td data-label="Bookings">{agent.bookings_count}</td><td className="money" data-label="Earned">{formatINR(agent.earned)}</td><td className="money" data-label="Paid">{formatINR(agent.paid)}</td>
            <td className="money money-strong" data-label="Outstanding">{formatINR(agent.outstanding)}</td><td data-label="Status"><span className={`status-badge ${Number(agent.outstanding) <= 0 ? "status-confirmed" : Number(agent.paid) > 0 ? "status-blocked" : "status-cancelled"}`}>{commissionStatus(Number(agent.earned), Number(agent.paid))}</span></td>
          </RecordTableRow>)}
          {!filteredAgents.length && <tr><td className="mobile-card-empty" colSpan={6}><div className="empty-state"><strong>{query ? "No matching agents" : "No agents yet"}</strong><span>{query ? "Try a different name, phone or email." : "Create one here or while entering an agent booking."}</span></div></td></tr>}
          </tbody>
        </table>
      </div>

      {agentModalOpen && (
        <ModalLayer>
        <div className="modal-backdrop" role="presentation" onMouseDown={() => setAgentModalOpen(false)}>
          <section
            className="modal-card agent-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="agent-dialog-title"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <button className="modal-close" type="button" onClick={() => setAgentModalOpen(false)} aria-label="Close">
              <X size={20} />
            </button>
            <p className="eyebrow">New referral partner</p>
            <h2 id="agent-dialog-title">Add an agent</h2>
            <p className="muted">Add the contact once. It will immediately become available in bookings and commission tracking.</p>
            <AgentForm onCancel={() => setAgentModalOpen(false)} onSaved={handleSaved} />
          </section>
        </div>
        </ModalLayer>
      )}
    </>
  );
}
