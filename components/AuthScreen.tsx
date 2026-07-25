"use client";

import { useState } from "react";
import { AlertCircle, ArrowRight, LockKeyhole } from "lucide-react";
import { getBrowserSupabase } from "@/lib/supabase/client";

type AuthScreenProps = {
  configured: boolean;
  denied?: boolean;
  email?: string | null;
};

export function AuthScreen({ configured, denied = false, email }: AuthScreenProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function signIn() {
    const supabase = getBrowserSupabase();
    if (!supabase) {
      setError("The production connection is not configured yet.");
      return;
    }
    setLoading(true);
    setError("");
    const { error: signInError } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${window.location.origin}/auth/callback?next=/`,
        scopes: "openid email profile",
      },
    });
    if (signInError) {
      setLoading(false);
      setError(signInError.message);
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-brand">
        <img
          className="auth-logo"
          src="/brand/svg/color-variants/logo-full-white.svg"
          alt="Samara"
        />
        <div>
          <p className="eyebrow eyebrow-light">Samara Resort · Vythiri</p>
          <h1>Warm hospitality.<br />Clean operations.</h1>
          <p className="auth-copy">
            Bookings, arrivals, guest payments, agent settlements and owner reporting
            in one calm workspace.
          </p>
        </div>
        <div className="auth-trust">
          <LockKeyhole size={18} />
          <span>Invite-only access · Private guest data · Complete audit history</span>
        </div>
      </section>

      <section className="auth-panel">
        <div className="auth-card">
          <img
            className="auth-mark"
            src="/brand/app-icons/app-icon-forest-128x128.png"
            alt=""
            aria-hidden="true"
          />
          <p className="eyebrow">Samara CRM · SBS 2.0</p>
          <h2>{denied ? "Access not approved" : "Welcome back"}</h2>
          <p className="muted">
            {denied
              ? `${email ?? "This Google account"} is not on the approved staff list. Ask an Owner/Admin to invite this exact email.`
              : "Sign in with the approved Google account used for resort operations."}
          </p>

          {!configured && (
            <div className="notice notice-warning">
              <AlertCircle size={18} />
              <span>Local preview is ready. Production sign-in activates after deployment configuration.</span>
            </div>
          )}

          {error && (
            <div className="notice notice-error" role="alert">
              <AlertCircle size={18} />
              <span>{error}</span>
            </div>
          )}

          {!denied && (
            <button className="button button-primary button-large" onClick={signIn} disabled={loading || !configured}>
              <span className="google-g" aria-hidden="true">G</span>
              {loading ? "Opening Google…" : "Continue with Google"}
              <ArrowRight size={18} />
            </button>
          )}

          {denied && (
            <a className="button button-secondary button-large" href="/auth/signout">
              Sign in with another account
            </a>
          )}
          <p className="auth-footnote">Only basic identity, email and profile access are requested.</p>
        </div>
      </section>
    </main>
  );
}
