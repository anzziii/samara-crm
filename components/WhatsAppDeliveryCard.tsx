"use client";

import { useEffect, useState } from "react";
import type { RealtimePostgresChangesPayload } from "@supabase/supabase-js";
import {
  AlertTriangle,
  CheckCheck,
  Clock3,
  LoaderCircle,
  MessageCircle,
  RotateCw,
  Send,
} from "lucide-react";
import { formatDateTime } from "@/lib/domain";
import { getBrowserSupabase } from "@/lib/supabase/client";
import {
  whatsappKindLabel,
  whatsappStatusLabel,
  type WhatsAppDeliveryStatus,
  type WhatsAppMessageKind,
} from "@/lib/whatsapp";

export type WhatsAppMessage = {
  id: string;
  booking_id: string;
  kind: WhatsAppMessageKind;
  status: WhatsAppDeliveryStatus;
  scheduled_for: string;
  sent_at: string | null;
  delivered_at: string | null;
  read_at: string | null;
  last_error: string | null;
  attempt_count: number;
};

export function WhatsAppDeliveryCard({
  bookingId,
  initialMessages,
  canEdit,
  automationEnabled = true,
}: {
  bookingId: string;
  initialMessages: WhatsAppMessage[];
  canEdit: boolean;
  automationEnabled?: boolean;
}) {
  const [messages, setMessages] = useState(initialMessages);
  const [retrying, setRetrying] = useState("");
  const [confirmingResend, setConfirmingResend] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    const supabase = getBrowserSupabase();
    if (!supabase) return;
    const channel = supabase
      .channel(`whatsapp-delivery-${bookingId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "whatsapp_messages",
          filter: `booking_id=eq.${bookingId}`,
        },
        (payload: RealtimePostgresChangesPayload<WhatsAppMessage>) => {
          const next = payload.new as WhatsAppMessage;
          if (!next?.id) return;
          setMessages((current) =>
            [...current.filter((message) => message.id !== next.id), next].sort((a, b) =>
              a.kind.localeCompare(b.kind),
            ),
          );
        },
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [bookingId]);

  async function retry(message: WhatsAppMessage) {
    setRetrying(message.id);
    setError("");
    try {
      const response = await fetch("/api/whatsapp/dispatch", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          bookingId,
          retryMessageId: message.id,
        }),
      });
      const result = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(result.error || "WhatsApp retry failed.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "WhatsApp retry failed.");
    } finally {
      setRetrying("");
    }
  }

  return (
    <section className="content-card whatsapp-delivery-card">
      <p className="card-label">Guest WhatsApp</p>
      <h3>Automated delivery</h3>
      {messages.length ? (
        <div className="whatsapp-delivery-list">
          {messages.map((message) => {
            const needsAttention = Boolean(message.last_error);
            const statusClass = ["failed", "budget_paused"].includes(message.status) || needsAttention
              ? "danger"
              : ["delivered", "read"].includes(message.status)
                ? "success"
                : "neutral";
            return (
              <article className="whatsapp-delivery-item" key={message.id}>
                <div className={`whatsapp-delivery-icon ${statusClass}`}>
                  <StatusIcon status={message.status} />
                </div>
                <div className="whatsapp-delivery-copy">
                  <strong>{whatsappKindLabel(message.kind)}</strong>
                  <span className={`whatsapp-status ${statusClass}`}>
                    {whatsappStatusLabel(message.status)}
                  </span>
                  <small>
                    {statusTime(message)}
                  </small>
                  {message.last_error && (
                    <small className="whatsapp-delivery-error">{message.last_error}</small>
                  )}
                  {canEdit && ["failed", "retry"].includes(message.status) && (
                    <button
                      className="text-button whatsapp-retry"
                      type="button"
                      onClick={() => retry(message)}
                      disabled={Boolean(retrying)}
                    >
                      {retrying === message.id ? (
                        <LoaderCircle className="spin" size={14} />
                      ) : (
                        <RotateCw size={14} />
                      )}
                      Retry now
                    </button>
                  )}
                  {canEdit && message.status === "sent" && message.last_error && (
                    confirmingResend === message.id ? (
                      <div className="whatsapp-resend-confirmation">
                        <small>
                          Meta accepted the earlier message. Resending may create a duplicate and
                          may be charged again.
                        </small>
                        <div>
                          <button
                            className="text-button whatsapp-retry"
                            type="button"
                            onClick={() => retry(message)}
                            disabled={Boolean(retrying)}
                          >
                            {retrying === message.id ? (
                              <LoaderCircle className="spin" size={14} />
                            ) : (
                              <RotateCw size={14} />
                            )}
                            Resend anyway
                          </button>
                          <button
                            className="text-button"
                            type="button"
                            onClick={() => setConfirmingResend("")}
                            disabled={Boolean(retrying)}
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        className="text-button whatsapp-retry"
                        type="button"
                        onClick={() => setConfirmingResend(message.id)}
                      >
                        <RotateCw size={14} />
                        Resend confirmation
                      </button>
                    )
                  )}
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <p className="muted whatsapp-delivery-empty">
          {automationEnabled
            ? "Automations will appear here for new confirmed bookings."
            : "Automatic WhatsApp messages were turned off for this booking."}
        </p>
      )}
      {error && <div className="notice notice-error whatsapp-delivery-notice">{error}</div>}
    </section>
  );
}

function StatusIcon({ status }: { status: WhatsAppDeliveryStatus }) {
  if (status === "failed" || status === "budget_paused") return <AlertTriangle size={18} />;
  if (status === "read") return <CheckCheck size={18} />;
  if (status === "delivered") return <CheckCheck size={18} />;
  if (status === "sent") return <Send size={18} />;
  if (status === "processing") return <LoaderCircle className="spin" size={18} />;
  if (status === "skipped") return <MessageCircle size={18} />;
  return <Clock3 size={18} />;
}

function statusTime(message: WhatsAppMessage) {
  if (message.read_at) return `Read ${formatDateTime(message.read_at)}`;
  if (message.delivered_at) return `Delivered ${formatDateTime(message.delivered_at)}`;
  if (message.sent_at) return `Accepted ${formatDateTime(message.sent_at)}`;
  if (message.status === "skipped") return "No guest message was sent";
  return `Scheduled ${formatDateTime(message.scheduled_for)}`;
}
