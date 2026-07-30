"use client";

import { useEffect, useState } from "react";
import { BellOff, BellRing, LoaderCircle, Send, Smartphone } from "lucide-react";
import { getBrowserSupabase } from "@/lib/supabase/client";

type PushState = "checking" | "enabled" | "disabled" | "blocked" | "unsupported";

export function NotificationSettings({ userId }: { userId: string }) {
  const [pushState, setPushState] = useState<PushState>("checking");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [messageError, setMessageError] = useState(false);

  useEffect(() => {
    void inspectPushState().then(setPushState);
  }, []);

  async function enablePush() {
    setBusy(true);
    setMessage("");
    setMessageError(false);
    try {
      if (
        !("serviceWorker" in navigator) ||
        !("PushManager" in window) ||
        !("Notification" in window)
      ) {
        setPushState("unsupported");
        return;
      }
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setPushState(permission === "denied" ? "blocked" : "disabled");
        return;
      }
      const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
      if (!publicKey) throw new Error("Push delivery is not configured.");
      const registration = await navigator.serviceWorker.ready;
      const existing = await registration.pushManager.getSubscription();
      const subscription =
        existing ??
        (await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(publicKey),
        }));
      const serialized = subscription.toJSON();
      if (!serialized.endpoint || !serialized.keys?.p256dh || !serialized.keys?.auth) {
        throw new Error("The device did not return a valid push subscription.");
      }
      const supabase = getBrowserSupabase();
      if (!supabase) throw new Error("The production connection is unavailable.");
      const { error } = await supabase.from("push_subscriptions").upsert(
        {
          user_id: userId,
          endpoint: serialized.endpoint,
          p256dh: serialized.keys.p256dh,
          auth: serialized.keys.auth,
          user_agent: navigator.userAgent,
        },
        { onConflict: "endpoint" },
      );
      if (error) throw error;
      setPushState("enabled");
      setMessage("Phone notifications are enabled on this device.");
    } catch (caught) {
      setPushState("unsupported");
      setMessageError(true);
      setMessage(
        caught instanceof Error
          ? caught.message
          : "This device could not enable phone notifications.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function disablePush() {
    setBusy(true);
    setMessage("");
    setMessageError(false);
    try {
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription();
      if (subscription) {
        const supabase = getBrowserSupabase();
        if (supabase) {
          await supabase
            .from("push_subscriptions")
            .delete()
            .eq("endpoint", subscription.endpoint);
        }
        await subscription.unsubscribe();
      }
      setPushState("disabled");
      setMessage("Phone notifications are off on this device.");
    } catch (caught) {
      setMessageError(true);
      setMessage(
        caught instanceof Error
          ? caught.message
          : "Phone notifications could not be disabled.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function testPush() {
    setBusy(true);
    setMessage("");
    setMessageError(false);
    try {
      const response = await fetch("/api/notifications/test", { method: "POST" });
      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        throw new Error(payload.error || "Test notification could not be sent.");
      }
      setMessage("Test sent. It should appear as a normal phone notification.");
    } catch (caught) {
      setMessageError(true);
      setMessage(
        caught instanceof Error ? caught.message : "Test notification could not be sent.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      className="content-card settings-section notification-settings-card"
      id="settings-notifications"
    >
      <div className="settings-card-heading">
        <span className="settings-card-icon"><BellRing size={21} /></span>
        <div>
          <p className="card-label">This device</p>
          <h3>Notification settings</h3>
          <p className="muted">
            Receive new-booking alerts even when Samara is closed. Configure this separately on
            every staff phone.
          </p>
        </div>
      </div>

      <div className={`notification-device-state ${pushState}`}>
        <span className="notification-device-icon">
          {pushState === "enabled" ? <Smartphone size={22} /> : <BellOff size={22} />}
        </span>
        <span>
          <strong>{pushLabel(pushState)}</strong>
          <small>{pushHelp(pushState)}</small>
        </span>
      </div>

      <div className="notification-settings-actions">
        {pushState === "enabled" ? (
          <>
            <button className="button button-secondary" type="button" onClick={testPush} disabled={busy}>
              {busy ? <LoaderCircle className="spin" size={17} /> : <Send size={17} />}
              Send test
            </button>
            <button className="button button-quiet" type="button" onClick={disablePush} disabled={busy}>
              Disable on this device
            </button>
          </>
        ) : (
          <button
            className="button button-primary"
            type="button"
            onClick={enablePush}
            disabled={busy || pushState === "blocked" || pushState === "unsupported"}
          >
            {busy ? <LoaderCircle className="spin" size={17} /> : <BellRing size={17} />}
            Enable on this device
          </button>
        )}
      </div>
      {message && (
        <div
          className={`notice ${messageError ? "notice-error" : "notice-success"} notification-settings-message`}
          role={messageError ? "alert" : "status"}
        >
          {message}
        </div>
      )}
    </section>
  );
}

async function inspectPushState(): Promise<PushState> {
  if (
    !("serviceWorker" in navigator) ||
    !("PushManager" in window) ||
    !("Notification" in window)
  ) {
    return "unsupported";
  }
  if (Notification.permission === "denied") return "blocked";
  if (Notification.permission !== "granted") return "disabled";
  const registration = await navigator.serviceWorker.ready;
  return (await registration.pushManager.getSubscription()) ? "enabled" : "disabled";
}

function pushLabel(state: PushState) {
  if (state === "enabled") return "Phone notifications enabled";
  if (state === "blocked") return "Notifications are blocked";
  if (state === "unsupported") return "Notifications unavailable here";
  if (state === "checking") return "Checking this device";
  return "Phone notifications are off";
}

function pushHelp(state: PushState) {
  if (state === "enabled") return "New booking alerts can reach this phone when the app is closed.";
  if (state === "blocked") {
    return "Allow Samara notifications in this phone or browser’s system settings, then reopen the app.";
  }
  if (state === "unsupported") {
    return "On iPhone, install Samara on the Home Screen first. Android users should open the installed app.";
  }
  return "Enable once on every phone that should receive booking alerts.";
}

function urlBase64ToUint8Array(base64String: string) {
  const padding = "=".repeat((4 - base64String.length % 4) % 4);
  const base64 = (base64String + padding).replaceAll("-", "+").replaceAll("_", "/");
  const rawData = window.atob(base64);
  return Uint8Array.from([...rawData].map((character) => character.charCodeAt(0)));
}
