"use client";

import { useState } from "react";
import { LoaderCircle, Save } from "lucide-react";
import { getBrowserSupabase } from "@/lib/supabase/client";

type Settings = {
  resort_name: string;
  location: string;
  contact_phone: string;
  caretaker_name: string;
  caretaker_phone: string;
  map_url: string;
  pdf_footer: string;
  confirmation_terms: string[];
};

export function SettingsForm({ settings, canEdit }: { settings: Settings; canEdit: boolean }) {
  const [form, setForm] = useState({ ...settings, confirmation_terms: settings.confirmation_terms.join("\n") });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function save(event: React.FormEvent) {
    event.preventDefault();
    const supabase = getBrowserSupabase();
    if (!supabase || !canEdit) return;
    setBusy(true);
    setMessage("");
    const { data: userData } = await supabase.auth.getUser();
    const { error } = await supabase
      .from("resort_settings")
      .update({
        resort_name: form.resort_name.trim(),
        location: form.location.trim(),
        contact_phone: form.contact_phone.trim(),
        caretaker_name: form.caretaker_name.trim(),
        caretaker_phone: form.caretaker_phone.trim(),
        map_url: form.map_url.trim(),
        pdf_footer: form.pdf_footer.trim(),
        confirmation_terms: form.confirmation_terms.split("\n").map((term) => term.trim()).filter(Boolean),
        updated_by: userData.user?.id,
      })
      .eq("id", true);
    setBusy(false);
    setMessage(error ? error.message : "Settings saved.");
  }

  return (
    <form className="stack" aria-busy={busy} onSubmit={save}>
      <section className="content-card">
        <p className="card-label">Property identity</p>
        <div className="form-grid">
          <div className="field"><label htmlFor="settings-resort-name">Resort name</label><input id="settings-resort-name" disabled={!canEdit} value={form.resort_name} onChange={(event) => setForm({ ...form, resort_name: event.target.value })} /></div>
          <div className="field"><label htmlFor="settings-location">Location</label><input id="settings-location" disabled={!canEdit} value={form.location} onChange={(event) => setForm({ ...form, location: event.target.value })} /></div>
          <div className="field"><label htmlFor="settings-contact-phone">Contact phone</label><input id="settings-contact-phone" disabled={!canEdit} inputMode="tel" autoComplete="tel" value={form.contact_phone} onChange={(event) => setForm({ ...form, contact_phone: event.target.value })} /></div>
          <div className="field"><label htmlFor="settings-map-url">Map URL</label><input id="settings-map-url" disabled={!canEdit} type="url" value={form.map_url} onChange={(event) => setForm({ ...form, map_url: event.target.value })} /></div>
        </div>
      </section>
      <section className="content-card">
        <p className="card-label">Guest operations</p>
        <div className="form-grid">
          <div className="field"><label htmlFor="settings-caretaker-name">Caretaker name</label><input id="settings-caretaker-name" disabled={!canEdit} autoComplete="name" value={form.caretaker_name} onChange={(event) => setForm({ ...form, caretaker_name: event.target.value })} /></div>
          <div className="field"><label htmlFor="settings-caretaker-phone">Caretaker phone</label><input id="settings-caretaker-phone" disabled={!canEdit} inputMode="tel" autoComplete="tel" value={form.caretaker_phone} onChange={(event) => setForm({ ...form, caretaker_phone: event.target.value })} /></div>
          <div className="field span-2"><label htmlFor="settings-confirmation-terms">Confirmation terms — one per line</label><textarea id="settings-confirmation-terms" disabled={!canEdit} rows={9} value={form.confirmation_terms} onChange={(event) => setForm({ ...form, confirmation_terms: event.target.value })} /></div>
          <div className="field span-2"><label htmlFor="settings-pdf-footer">PDF footer</label><input id="settings-pdf-footer" disabled={!canEdit} value={form.pdf_footer} onChange={(event) => setForm({ ...form, pdf_footer: event.target.value })} /></div>
        </div>
      </section>
      {message && <div className={message === "Settings saved." ? "notice notice-success" : "notice notice-error"} role={message === "Settings saved." ? "status" : "alert"}>{message}</div>}
      {canEdit && <div className="form-actions"><button className="button button-primary" disabled={busy}>{busy ? <LoaderCircle className="spin" size={17} /> : <Save size={17} />} Save settings</button></div>}
    </form>
  );
}
