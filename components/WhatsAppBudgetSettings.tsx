"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  CircleDollarSign,
  LoaderCircle,
  Save,
  ShieldCheck,
} from "lucide-react";
import { formatINR } from "@/lib/domain";
import {
  whatsappBudgetPercent,
  whatsappBudgetState,
} from "@/lib/whatsapp-budget";

type BudgetSettings = {
  warningLimit: number;
  pauseLimit: number;
  messageCost: number;
  used: number;
  pausedCount: number;
};

export function WhatsAppBudgetSettings({
  initial,
  canEdit,
}: {
  initial: BudgetSettings;
  canEdit: boolean;
}) {
  const [warningLimit, setWarningLimit] = useState(String(initial.warningLimit));
  const [pauseLimit, setPauseLimit] = useState(String(initial.pauseLimit));
  const [used, setUsed] = useState(initial.used);
  const [pausedCount, setPausedCount] = useState(initial.pausedCount);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const warning = Number(warningLimit);
  const pause = Number(pauseLimit);
  const state = useMemo(
    () =>
      whatsappBudgetState({
        used,
        warningLimit: warning,
        pauseLimit: pause,
        nextMessageCost: initial.messageCost,
      }),
    [initial.messageCost, pause, used, warning],
  );
  const percent = whatsappBudgetPercent(used, pause);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!canEdit) return;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/settings/whatsapp-budget", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ warningLimit: warning, pauseLimit: pause }),
      });
      const result = (await response.json().catch(() => ({}))) as {
        error?: string;
        used?: number;
        paused?: boolean;
        pausedCount?: number;
      };
      if (!response.ok) throw new Error(result.error || "Budget settings could not be saved.");
      setUsed(Number(result.used ?? used));
      setPausedCount(Number(result.pausedCount ?? 0));
      setMessage(
        result.paused
          ? "Limits saved. WhatsApp automation is paused."
          : "WhatsApp budget limits saved.",
      );
    } catch (caught) {
      setMessage(
        caught instanceof Error ? caught.message : "Budget settings could not be saved.",
      );
    } finally {
      setBusy(false);
    }
  }

  const saved = message.includes("saved") || message.includes("Limits saved");

  return (
    <section
      className={`content-card settings-section whatsapp-budget-card ${state}`}
      id="settings-whatsapp-budget"
    >
      <div className="whatsapp-budget-heading">
        <div>
          <p className="card-label">Monthly spending safeguard</p>
          <h3>WhatsApp budget controls</h3>
          <p className="muted">
            Warn staff at one limit and automatically stop all CRM WhatsApp messages at the
            second.
          </p>
        </div>
        <span className={`whatsapp-budget-state ${state}`}>
          {state === "paused" ? (
            <AlertTriangle size={16} />
          ) : state === "warning" ? (
            <CircleDollarSign size={16} />
          ) : (
            <ShieldCheck size={16} />
          )}
          {state === "paused" ? "Paused" : state === "warning" ? "Warning" : "Protected"}
        </span>
      </div>

      <div
        className="whatsapp-budget-meter"
        aria-label={`${percent.toFixed(0)}% of pause limit used`}
      >
        <span style={{ width: `${percent}%` }} />
      </div>
      <div className="whatsapp-budget-summary">
        <strong>{formatINR(used)} committed this month</strong>
        <span>{formatINR(pause)} pause limit</span>
      </div>

      {pausedCount > 0 && (
        <div className="notice notice-error" role="alert">
          {pausedCount} queued message{pausedCount === 1 ? " is" : "s are"} paused. Raising the
          limit resumes the queue automatically.
        </div>
      )}

      <form className="whatsapp-budget-form" onSubmit={save} aria-busy={busy}>
        <div className="field">
          <label htmlFor="whatsapp-warning-limit">Warning at</label>
          <div className="currency-input">
            <span aria-hidden="true">₹</span>
            <input
              id="whatsapp-warning-limit"
              type="number"
              inputMode="decimal"
              min="0"
              max="1000000"
              step="1"
              disabled={!canEdit}
              value={warningLimit}
              onChange={(event) => setWarningLimit(event.target.value)}
            />
          </div>
          <small>Shows a CRM notification. Messages continue.</small>
        </div>
        <div className="field">
          <label htmlFor="whatsapp-pause-limit">Pause at</label>
          <div className="currency-input">
            <span aria-hidden="true">₹</span>
            <input
              id="whatsapp-pause-limit"
              type="number"
              inputMode="decimal"
              min="1"
              max="1000000"
              step="1"
              disabled={!canEdit}
              value={pauseLimit}
              onChange={(event) => setPauseLimit(event.target.value)}
            />
          </div>
          <small>Server blocks the next message before this limit can be exceeded.</small>
        </div>
        {canEdit && (
          <button className="button button-primary whatsapp-budget-save" disabled={busy}>
            {busy ? <LoaderCircle className="spin" size={17} /> : <Save size={17} />}
            Save limits
          </button>
        )}
      </form>

      <p className="field-help whatsapp-budget-note">
        The CRM reserves {formatINR(initial.messageCost)} per outgoing message as a conservative
        estimate. The counter resets automatically on the first day of every month; Meta&apos;s
        final invoice remains authoritative.
      </p>
      {message && (
        <div
          className={saved ? "notice notice-success" : "notice notice-error"}
          role={saved ? "status" : "alert"}
        >
          {message}
        </div>
      )}
    </section>
  );
}
