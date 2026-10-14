import { AppShell } from "@/components/AppShell";
import { NotificationSettings } from "@/components/NotificationSettings";
import { SettingsForm } from "@/components/SettingsForm";
import { BookingAutomationSettings } from "@/components/BookingAutomationSettings";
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
        <div><p className="eyebrow">Workspace configuration</p><h2>Settings</h2><p className="muted">Manage the property, staff contact, alerts, and guest communication from one organized workspace.</p></div>
      </div>

      <nav className="settings-group-nav" aria-label="Settings groups">
        <a href="#property-operations">Property operations</a>
        <a href="#communications">Communications</a>
      </nav>

      <section className="settings-group" id="property-operations">
        <div className="settings-group-heading">
          <div>
            <p className="eyebrow">Property operations</p>
            <h3>Property & guest support</h3>
            <p className="muted">Identity, caretaker contact, and the content used in official guest confirmations.</p>
          </div>
        </div>
        <BookingAutomationSettings initial={{ auto_stay_status: settings.auto_stay_status ?? false, auto_guest_payment: settings.auto_guest_payment ?? false, check_in_time: settings.check_in_time, check_out_time: settings.check_out_time, timezone: settings.timezone }} canEdit={profile.role === "owner_admin"} />
        <SettingsForm settings={settings} canEdit={profile.role === "owner_admin"} />
      </section>

      <section className="settings-group" id="communications">
        <div className="settings-group-heading">
          <div>
            <p className="eyebrow">Communications</p>
            <h3>Notifications & WhatsApp</h3>
            <p className="muted">Control staff alerts, guest messaging automation, and monthly spending safeguards.</p>
          </div>
        </div>

        <div className="settings-card-grid settings-communications-grid">
          <NotificationSettings userId={profile.id} />
          <section
            className="content-card settings-section whatsapp-settings-card"
            id="settings-whatsapp-automation"
          >
            <p className="card-label">Guest messaging</p>
            <div className="whatsapp-settings-heading">
              <div>
                <h3>WhatsApp automation</h3>
                <p className="muted">
                  Confirmation PDFs send after booking save. Eligible pre-arrival reminders send
                  the evening before check-in. Late-booking confirmations provide caretaker
                  contact because no reminder follows.
                </p>
              </div>
              <span className={`whatsapp-configuration-badge ${whatsapp.ready ? "ready" : "setup"}`}>
                {whatsapp.ready ? "Active" : "Setup required"}
              </span>
            </div>
            <dl className="settings-status-list">
              <div><dt>Booking confirmation</dt><dd>Automatic after save</dd></div>
              <div><dt>Pre-arrival reminder</dt><dd>Eligible bookings only</dd></div>
              <div><dt>Late booking support</dt><dd>Caretaker contact</dd></div>
            </dl>
            {!whatsapp.ready && (
              <p className="field-help">
                Automation remains safely off until the official number, Meta templates, webhook,
                and billing method are connected.
              </p>
            )}
          </section>
        </div>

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
      </section>
    </AppShell>
  );
}
