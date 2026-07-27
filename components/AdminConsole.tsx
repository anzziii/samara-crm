"use client";

import { useState } from "react";
import { Copy, KeyRound, LoaderCircle, Plus, Power } from "lucide-react";
import { getBrowserSupabase } from "@/lib/supabase/client";

type ApprovedUser = {
  email: string;
  role: "owner_admin" | "booking_staff" | "owner_viewer";
  display_name: string | null;
  is_active: boolean;
  created_at: string;
};

export function AdminConsole({ users }: { users: ApprovedUser[] }) {
  const [approved, setApproved] = useState(users);
  const [form, setForm] = useState({ email: "", display_name: "", role: "booking_staff" as ApprovedUser["role"] });
  const [linkName, setLinkName] = useState("Agent availability");
  const [newLink, setNewLink] = useState("");
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");

  async function addUser(event: React.FormEvent) {
    event.preventDefault();
    const supabase = getBrowserSupabase();
    if (!supabase) return;
    setBusy("user");
    setMessage("");
    const email = form.email.trim().toLowerCase();
    const { data, error } = await supabase
      .from("approved_users")
      .upsert({ email, role: form.role, display_name: form.display_name.trim() || null, is_active: true })
      .select("*")
      .single();
    setBusy("");
    if (error) return setMessage(error.message);
    setApproved((current) => [...current.filter((item) => item.email !== email), data].sort((a, b) => a.email.localeCompare(b.email)));
    setForm({ email: "", display_name: "", role: "booking_staff" });
    setMessage("Access allowlist updated.");
  }

  async function toggleUser(user: ApprovedUser) {
    const supabase = getBrowserSupabase();
    if (!supabase) return;
    setBusy(user.email);
    setMessage("");
    const active = !user.is_active;
    const { error } = await supabase.from("approved_users").update({ is_active: active }).eq("email", user.email);
    if (!error) {
      await supabase.from("profiles").update({ is_active: active }).eq("email", user.email);
      setApproved((current) => current.map((item) => item.email === user.email ? { ...item, is_active: active } : item));
    }
    setBusy("");
    setMessage(error ? error.message : active ? "User access restored." : "User access suspended.");
  }

  async function createAvailabilityLink(event: React.FormEvent) {
    event.preventDefault();
    const supabase = getBrowserSupabase();
    if (!supabase) return;
    setBusy("link");
    setMessage("");
    const { data, error } = await supabase.rpc("create_public_availability_link", { p_name: linkName.trim() });
    setBusy("");
    if (error) return setMessage(error.message);
    const url = `${window.location.origin}/public/availability/${data}`;
    setNewLink(url);
    setMessage("A new read-only link was created. Copy it now; the token is not stored in readable form.");
  }

  return (
    <div className="stack">
      <section className="content-card">
        <p className="card-label">Role-based access</p>
        <h3>Approved Google accounts</h3>
        <p className="muted">Adding an email permits its next Google sign-in. Suspending access takes effect immediately.</p>
        <form className="form-grid three" aria-busy={busy === "user"} onSubmit={addUser}>
          <div className="field"><label htmlFor="admin-user-email">Email *</label><input id="admin-user-email" type="email" required autoComplete="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} /></div>
          <div className="field"><label htmlFor="admin-user-name">Display name</label><input id="admin-user-name" autoComplete="name" value={form.display_name} onChange={(event) => setForm({ ...form, display_name: event.target.value })} /></div>
          <div className="field"><label htmlFor="admin-user-role">Role</label><select id="admin-user-role" value={form.role} onChange={(event) => setForm({ ...form, role: event.target.value as ApprovedUser["role"] })}><option value="booking_staff">Booking staff</option><option value="owner_viewer">Owner viewer</option><option value="owner_admin">Owner / admin</option></select></div>
          <div className="field"><button className="button button-primary" disabled={Boolean(busy)}>{busy === "user" ? <LoaderCircle className="spin" size={17} /> : <Plus size={17} />} Add or update user</button></div>
        </form>
        <div className="data-table-wrap compact-table">
          <table className="data-table mobile-card-table admin-users-table"><thead><tr><th>User</th><th>Role</th><th>Access</th><th /></tr></thead><tbody>
            {approved.map((user) => <tr key={user.email}><td data-label="User"><strong>{user.display_name || user.email.split("@")[0]}</strong><br /><span className="muted">{user.email}</span></td><td data-label="Role">{roleLabel(user.role)}</td><td data-label="Access"><span className={`status-badge ${user.is_active ? "status-confirmed" : "status-cancelled"}`}>{user.is_active ? "Active" : "Suspended"}</span></td><td data-label="Action"><button className="icon-button" title={user.is_active ? "Suspend access" : "Restore access"} aria-label={user.is_active ? `Suspend ${user.email}` : `Restore ${user.email}`} onClick={() => toggleUser(user)} disabled={Boolean(busy)}>{busy === user.email ? <LoaderCircle className="spin" size={17} /> : <Power size={17} />}</button></td></tr>)}
          </tbody></table>
        </div>
      </section>

      <section className="content-card">
        <p className="card-label">Privacy-safe sharing</p>
        <h3>Public availability link</h3>
        <p className="muted">The public view exposes only dates, unit codes, sold/blocked/available status, and daily guest type. It never exposes guest or payment data.</p>
        <form className="form-grid" aria-busy={busy === "link"} onSubmit={createAvailabilityLink}>
          <div className="field"><label htmlFor="availability-link-name">Link name</label><input id="availability-link-name" value={linkName} onChange={(event) => setLinkName(event.target.value)} /></div>
          <div className="field"><button className="button button-secondary" disabled={Boolean(busy)}>{busy === "link" ? <LoaderCircle className="spin" size={17} /> : <KeyRound size={17} />} Create secure link</button></div>
        </form>
        {newLink && <div className="copy-field"><input readOnly value={newLink} /><button className="button button-primary" onClick={() => navigator.clipboard.writeText(newLink)}><Copy size={17} /> Copy</button></div>}
      </section>
      {message && <div className="notice notice-warning" role="status" aria-live="polite">{message}</div>}
    </div>
  );
}

function roleLabel(role: ApprovedUser["role"]) {
  return role === "owner_admin" ? "Owner / admin" : role === "owner_viewer" ? "Owner viewer" : "Booking staff";
}
