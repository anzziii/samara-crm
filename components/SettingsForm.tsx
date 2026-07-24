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
    <form className="stack" onSubmit={save}>
      <section className="content-card">
        <p className="card-label">Property identity</p>
        <div className="form-grid">
          <div className="field"><label>Resort name</label><input disabled={!canEdit} value={form.resort_name} onChange={(event) => setForm({ ...form, resort_name: event.target.value })} /></div>
          <div className="field"><label>Location</label><input disabled={!canEdit} value={form.location} onChange={(event) => setForm({ ...form, location: event.target.value })} /></div>
          <div className="field"><label>Contact phone</label><input disabled={!canEdit} value={form.contact_phone} onChange={(event) => setForm({ ...form, contact_phone: event.target.value })} /></div>
          <div className="field"><label>Map URL</label><input disabled={!canEdit} type="url" value={form.map_url} onChange={(event) => setForm({ ...form, map_url: event.target.value })} /></div>
        </div>
      </section>
      <section className="content-card">
        <p className="card-label">Guest operations</p>
        <div className="form-grid">
          <div className="field"><label>Caretaker name</label><input disabled={!canEdit} value={form.caretaker_name} onChange={(event) => setForm({ ...form, caretaker_name: event.target.value })} /></div>
          <div className="field"><label>Caretaker phone</label><input disabled={!canEdit} value={form.caretaker_phone} onChange={(event) => setForm({ ...form, caretaker_phone: event.target.value })} /></div>
          <div className="field span-2"><label>Confirmation terms — one per line</label><textarea disabled={!canEdit} rows={9} value={form.confirmation_terms} onChange={(event) => setForm({ ...form, confirmation_terms: event.target.value })} /></div>
          <div className="field span-2"><label>PDF footer</label><input disabled={!canEdit} value={form.pdf_footer} onChange={(event) => setForm({ ...form, pdf_footer: event.target.value })} /></div>
        </div>
      </section>
      {message && <div className={message === "Settings saved." ? "notice notice-success" : "notice notice-error"}>{message}</div>}
      {canEdit && <div className="form-actions"><button className="button button-primary" disabled={busy}>{busy ? <LoaderCircle className="spin" size={17} /> : <Save size={17} />} Save settings</button></div>}
    </form>
  );
}
