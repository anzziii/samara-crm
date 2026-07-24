import { AppShell } from "@/components/AppShell";
import { SettingsForm } from "@/components/SettingsForm";
import { requireProfile } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const { supabase, profile } = await requireProfile();
  const { data: settings } = await supabase.from("resort_settings").select("*").eq("id", true).single();
  if (!settings) throw new Error("Resort settings are unavailable.");
  return (
    <AppShell profile={profile}>
      <div className="page-heading">
        <div><p className="eyebrow">Property configuration</p><h2>Settings</h2><p className="muted">Operational details used throughout the CRM and official confirmations.</p></div>
      </div>
      <SettingsForm settings={settings} canEdit={profile.role === "owner_admin"} />
    </AppShell>
  );
}
