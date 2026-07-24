import { AppShell } from "@/components/AppShell";
import { AgentsClient } from "@/components/AgentsClient";
import { requireProfile } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function AgentsPage() {
  const { supabase, profile } = await requireProfile();
  const { data: agents } = await supabase.from("agent_rollups").select("*").order("name");
  return (
    <AppShell profile={profile}>
      <AgentsClient agents={agents ?? []} canEdit={profile.role !== "owner_viewer"} />
    </AppShell>
  );
}
