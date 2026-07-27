"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, Save } from "lucide-react";
import { getBrowserSupabase } from "@/lib/supabase/client";

type AgentFormProps = {
  onCancel?: () => void;
  onSaved?: (agentId: string) => void;
};

export function AgentForm({ onCancel, onSaved }: AgentFormProps = {}) {
  const router = useRouter();
  const [form, setForm] = useState({ name: "", phone: "", email: "", notes: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const supabase = getBrowserSupabase();
    if (!supabase || !form.name.trim()) return;
    setBusy(true);
    setError("");
    const { data, error: insertError } = await supabase
      .from("agents")
      .insert({
        name: form.name.trim(),
        phone: form.phone.trim() || null,
        email: form.email.trim() || null,
        notes: form.notes.trim() || null,
      })
      .select("id")
      .single();
    setBusy(false);
    if (insertError) {
      setError(insertError.code === "23505" ? "An agent with this name already exists." : insertError.message);
      return;
    }
    if (onSaved) onSaved(data.id);
    else router.push(`/agents/${data.id}`);
  }

  return (
    <form className="content-card" aria-busy={busy} onSubmit={submit}>
      <div className="form-grid">
        <div className="field"><label htmlFor="agent-name">Agent name *</label><input id="agent-name" required value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} autoComplete="name" autoFocus /></div>
        <div className="field"><label htmlFor="agent-phone">Phone</label><input id="agent-phone" inputMode="tel" value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} autoComplete="tel" /></div>
        <div className="field"><label htmlFor="agent-email">Email</label><input id="agent-email" type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} autoComplete="email" /></div>
        <div className="field span-2"><label htmlFor="agent-notes">Notes</label><textarea id="agent-notes" rows={4} value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} /></div>
      </div>
      {error && <div className="notice notice-error" role="alert">{error}</div>}
      <div className="form-actions">
        <button type="button" className="button button-secondary" onClick={() => onCancel ? onCancel() : router.back()}>Cancel</button>
        <button className="button button-primary" disabled={busy}>{busy ? <LoaderCircle className="spin" size={17} /> : <Save size={17} />} Save agent</button>
      </div>
    </form>
  );
}
