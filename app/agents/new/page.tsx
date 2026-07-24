import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { AgentForm } from "@/components/AgentForm";
import { requireProfile } from "@/lib/auth";

export default async function NewAgentPage() {
  const { profile } = await requireProfile(["owner_admin", "booking_staff"]);
  return (
    <AppShell profile={profile}>
      <div className="page-heading">
        <div>
          <Link href="/agents" className="eyebrow inline-link"><ChevronLeft size={14} /> Back to agents</Link>
          <h2>Add an agent</h2>
          <p className="muted">Agent names are normalized to prevent accidental duplicates.</p>
        </div>
      </div>
      <AgentForm />
    </AppShell>
  );
}
