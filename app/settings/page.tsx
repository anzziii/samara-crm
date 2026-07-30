import { AppShell } from "@/components/AppShell";
import { SettingsForm } from "@/components/SettingsForm";
import { WhatsAppBudgetSettings } from "@/components/WhatsAppBudgetSettings";
import { requireProfile } from "@/lib/auth";
import { dateInTimeZone } from "@/lib/domain";
import { whatsappConfiguration } from "@/lib/whatsapp-server";
import { WHATSAPP_BUDGET_MESSAGE_COST_INR } from "@/lib/whatsapp-budget";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const { supabase, profile } = await requireProfile();
  const { data: settings } = await supabase.from("resort_settings").select("*").eq("id", true).single();
  if (!settings) throw new Error("Resort settings are unavailable.");
  const periodStart = `${dateInTimeZone(new Date(), settings.timezone).slice(0, 7)}-01`;
  const [usageResult, pausedResult] = await Promise.all([
    supabase
      .from("whatsapp_messages")
      .select("budget_reserved_inr")
      .eq("budget_period", periodStart)
      .in("status", ["processing", "sent", "delivered", "read"]),
    supabase
      .from("whatsapp_messages")
      .select("id", { count: "exact", head: true })
      .eq("status", "budget_paused"),
  ]);
  const used = (usageResult.data ?? []).reduce(
    (total, row) => total + Number(row.budget_reserved_inr || 0),
    0,
  );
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
              Confirmation PDFs send after booking save. Pre-arrival reminders send on the
              evening before check-in only when the booking was created at least two days before
              arrival. Late-booking confirmations provide caretaker contact because no reminder
              will follow.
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
      <WhatsAppBudgetSettings
        canEdit={profile.role === "owner_admin"}
        initial={{
          warningLimit: Number(settings.whatsapp_warning_limit_inr ?? 100),
          pauseLimit: Number(settings.whatsapp_pause_limit_inr ?? 200),
          messageCost: Number(
            settings.whatsapp_estimated_message_cost_inr ??
              WHATSAPP_BUDGET_MESSAGE_COST_INR,
          ),
          used,
          pausedCount: pausedResult.count ?? 0,
        }}
      />
      <SettingsForm settings={settings} canEdit={profile.role === "owner_admin"} />
    </AppShell>
  );
}
