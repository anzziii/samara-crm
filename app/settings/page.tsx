import { AppShell } from "@/components/AppShell";
import { SettingsForm } from "@/components/SettingsForm";
import { requireProfile } from "@/lib/auth";
import { whatsappConfiguration } from "@/lib/whatsapp-server";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const { supabase, profile } = await requireProfile();
  const { data: settings } = await supabase.from("resort_settings").select("*").eq("id", true).single();
  if (!settings) throw new Error("Resort settings are unavailable.");
  const whatsapp = whatsappConfiguration();
  return (
    <AppShell profile={profile}>
      <div className="page-heading">
        <div><p className="eyebrow">Property configuration</p><h2>Settings</h2><p className="muted">Operational details used throughout the CRM and official confirmations.</p></div>
      </div>
      <section className="content-card whatsapp-settings-card">
        <p className="card-label">Guest messaging</p>
        <div className="whatsapp-settings-heading">
          <div>
            <h3>WhatsApp automation</h3>
            <p className="muted">
              Confirmation PDFs send after booking save. Pre-arrival reminders send on the evening before check-in.
            </p>
          </div>
          <span className={`whatsapp-configuration-badge ${whatsapp.ready ? "ready" : "setup"}`}>
            {whatsapp.ready ? "Active" : "Setup required"}
          </span>
        </div>
        {!whatsapp.ready && (
          <p className="field-help">
            Automation remains safely off until the official Samara WhatsApp number, Meta templates,
            webhook and billing method are connected.
          </p>
        )}
      </section>
      <SettingsForm settings={settings} canEdit={profile.role === "owner_admin"} />
    </AppShell>
  );
}
