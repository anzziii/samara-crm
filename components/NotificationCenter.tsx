"use client";

import Link from "next/link";
import { Bell, BellRing, CheckCheck, LoaderCircle, Smartphone, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { getBrowserSupabase } from "@/lib/supabase/client";

type NotificationEvent = {
  id: string;
  event_type: string;
  title: string;
  message: string;
  href: string;
  created_by: string | null;
  created_at: string;
};

type PushState = "checking" | "enabled" | "disabled" | "blocked" | "unsupported";

export function NotificationCenter({ userId }: { userId: string }) {
  const [events, setEvents] = useState<NotificationEvent[]>([]);
  const [readIds, setReadIds] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [pushState, setPushState] = useState<PushState>("checking");
  const [pushBusy, setPushBusy] = useState(false);
  const [pushMessage, setPushMessage] = useState("");
  const [toast, setToast] = useState<NotificationEvent | null>(null);
  const unread = useMemo(
    () => events.filter((event) => !readIds.has(event.id)).length,
    [events, readIds],
  );

  const loadNotifications = useCallback(async () => {
    const supabase = getBrowserSupabase();
    if (!supabase) return;
    const [{ data: eventRows }, { data: readRows }] = await Promise.all([
      supabase
        .from("notification_events")
        .select("id, event_type, title, message, href, created_by, created_at")
        .order("created_at", { ascending: false })
        .limit(40),
      supabase
        .from("notification_reads")
        .select("notification_id")
        .eq("user_id", userId),
    ]);
    setEvents((eventRows ?? []) as NotificationEvent[]);
    setReadIds(new Set((readRows ?? []).map((row: { notification_id: string }) => row.notification_id)));
    setLoading(false);
  }, [userId]);

  useEffect(() => {
    const supabase = getBrowserSupabase();
    if (!supabase) return;
    const initialLoad = window.setTimeout(() => void loadNotifications(), 0);

    const channel = supabase
      .channel(`samara-notifications-${userId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "notification_events" },
        (payload: { new: Record<string, unknown> }) => {
          const event = payload.new as NotificationEvent;
          setEvents((current) => [event, ...current.filter((item) => item.id !== event.id)].slice(0, 40));
          if (event.created_by !== userId) setToast(event);
        },
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "notification_reads" },
        () => void loadNotifications(),
      )
      .subscribe();
    const poll = window.setInterval(loadNotifications, 60000);

    return () => {
      window.clearTimeout(initialLoad);
      window.clearInterval(poll);
      void supabase.removeChannel(channel);
    };
  }, [loadNotifications, userId]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 7000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    void inspectPushState().then(setPushState);
  }, []);

  async function markRead(notificationId: string) {
    const supabase = getBrowserSupabase();
    if (!supabase || readIds.has(notificationId)) return;
    setReadIds((current) => new Set(current).add(notificationId));
    await supabase
      .from("notification_reads")
      .upsert({ notification_id: notificationId, user_id: userId });
  }

  async function markAllRead() {
    const supabase = getBrowserSupabase();
    if (!supabase) return;
    const unreadEvents = events.filter((event) => !readIds.has(event.id));
    if (!unreadEvents.length) return;
    setReadIds(new Set(events.map((event) => event.id)));
    await supabase.from("notification_reads").upsert(
      unreadEvents.map((event) => ({ notification_id: event.id, user_id: userId })),
    );
  }

  async function enablePush() {
    setPushBusy(true);
    setPushMessage("");
    try {
      if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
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
      const subscription = existing ?? await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
      });
      const serialized = subscription.toJSON();
      if (!serialized.endpoint || !serialized.keys?.p256dh || !serialized.keys?.auth) {
        throw new Error("The device did not return a valid push subscription.");
      }
      const supabase = getBrowserSupabase();
      if (!supabase) throw new Error("The production connection is unavailable.");
      const { error } = await supabase.from("push_subscriptions").upsert({
        user_id: userId,
        endpoint: serialized.endpoint,
        p256dh: serialized.keys.p256dh,
        auth: serialized.keys.auth,
        user_agent: navigator.userAgent,
      }, { onConflict: "endpoint" });
      if (error) throw error;
      setPushState("enabled");
      setPushMessage("Phone notifications enabled. Send a test to verify this device.");
    } catch (caught) {
      setPushState("unsupported");
      setPushMessage(caught instanceof Error ? caught.message : "This device could not enable phone notifications.");
    } finally {
      setPushBusy(false);
    }
  }

  async function disablePush() {
    setPushBusy(true);
    try {
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription();
      if (subscription) {
        const supabase = getBrowserSupabase();
        if (supabase) {
          await supabase.from("push_subscriptions").delete().eq("endpoint", subscription.endpoint);
        }
        await subscription.unsubscribe();
      }
      setPushState("disabled");
      setPushMessage("");
    } finally {
      setPushBusy(false);
    }
  }

  async function testPush() {
    setPushBusy(true);
    setPushMessage("");
    try {
      const response = await fetch("/api/notifications/test", { method: "POST" });
      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(payload.error || "Test notification could not be sent.");
      setPushMessage("Test sent. It should appear as a normal phone notification.");
    } catch (caught) {
      setPushMessage(caught instanceof Error ? caught.message : "Test notification could not be sent.");
    } finally {
      setPushBusy(false);
    }
  }

  return (
    <div className="notification-center">
      <button
        type="button"
        className="notification-button"
        onClick={() => setOpen((current) => !current)}
        aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
        aria-expanded={open}
      >
        <Bell size={21} />
        {unread > 0 && <span className="notification-badge">{Math.min(unread, 99)}</span>}
      </button>

      {open && (
        <section className="notification-panel" role="dialog" aria-label="Notifications">
          <div className="notification-panel-head">
            <div>
              <p className="eyebrow">Team updates</p>
              <h2>Notifications</h2>
            </div>
            <button className="icon-button" type="button" onClick={() => setOpen(false)} aria-label="Close notifications">
              <X size={19} />
            </button>
          </div>

          <div className="push-control">
            <Smartphone size={19} />
            <div>
              <strong>{pushLabel(pushState)}</strong>
              <span>{pushHelp(pushState)}</span>
            </div>
            {pushState === "enabled" ? (
              <span className="push-control-actions">
                <button type="button" className="text-button" onClick={testPush} disabled={pushBusy}>Test</button>
                <button type="button" className="text-button" onClick={disablePush} disabled={pushBusy}>Disable</button>
              </span>
            ) : (
              <button type="button" className="button button-secondary" onClick={enablePush} disabled={pushBusy || pushState === "blocked"}>
                {pushBusy ? <LoaderCircle className="spin" size={16} /> : <BellRing size={16} />}
                Enable
              </button>
            )}
          </div>
          {pushMessage && <p className="push-message" role="status">{pushMessage}</p>}

          <div className="notification-list-head">
            <strong>{unread ? `${unread} unread` : "You’re all caught up"}</strong>
            {unread > 0 && (
              <button type="button" className="text-button" onClick={markAllRead}>
                <CheckCheck size={15} /> Mark all read
              </button>
            )}
          </div>

          <div className="notification-list">
            {loading ? (
              <div className="notification-empty"><LoaderCircle className="spin" size={20} /> Loading updates…</div>
            ) : events.length ? events.map((event) => {
              const isUnread = !readIds.has(event.id);
              return (
                <Link
                  href={event.href}
                  key={event.id}
                  className={isUnread ? "notification-item unread" : "notification-item"}
                  onClick={() => {
                    void markRead(event.id);
                    setOpen(false);
                  }}
                >
                  <span className="notification-dot" aria-hidden="true" />
                  <span>
                    <strong>{event.title}</strong>
                    <small>{event.message}</small>
                    <time dateTime={event.created_at}>{relativeTime(event.created_at)}</time>
                  </span>
                </Link>
              );
            }) : (
              <div className="notification-empty">New bookings and important property updates will appear here.</div>
            )}
          </div>
        </section>
      )}

      {toast && (
        <div className="notification-toast" role="status">
          <Link href={toast.href} onClick={() => { void markRead(toast.id); setToast(null); }}>
            <BellRing size={19} />
            <span><strong>{toast.title}</strong><small>{toast.message}</small></span>
          </Link>
          <button type="button" aria-label="Dismiss notification" onClick={() => setToast(null)}><X size={17} /></button>
        </div>
      )}
    </div>
  );
}

async function inspectPushState(): Promise<PushState> {
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
    return "unsupported";
  }
  if (Notification.permission === "denied") return "blocked";
  if (Notification.permission !== "granted") return "disabled";
  const registration = await navigator.serviceWorker.ready;
  return await registration.pushManager.getSubscription() ? "enabled" : "disabled";
}

function pushLabel(state: PushState) {
  if (state === "enabled") return "Phone notifications enabled";
  if (state === "blocked") return "Notifications blocked";
  if (state === "unsupported") return "Install the app for notifications";
  if (state === "checking") return "Checking this device";
  return "Phone notifications are off";
}

function pushHelp(state: PushState) {
  if (state === "enabled") return "New bookings can reach this device when the app is closed.";
  if (state === "blocked") return "Allow Samara notifications in your phone or browser settings.";
  if (state === "unsupported") return "On iPhone, add Samara to the Home Screen and reopen it.";
  return "Enable once on every phone that should receive new booking alerts.";
}

function relativeTime(value: string) {
  const elapsedMinutes = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 60000));
  if (elapsedMinutes < 1) return "Just now";
  if (elapsedMinutes < 60) return `${elapsedMinutes}m ago`;
  const hours = Math.floor(elapsedMinutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    timeZone: "Asia/Kolkata",
  }).format(new Date(value));
}

function urlBase64ToUint8Array(base64String: string) {
  const padding = "=".repeat((4 - base64String.length % 4) % 4);
  const base64 = (base64String + padding).replaceAll("-", "+").replaceAll("_", "/");
  const rawData = window.atob(base64);
  return Uint8Array.from([...rawData].map((character) => character.charCodeAt(0)));
}
