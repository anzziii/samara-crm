"use client";

import Link from "next/link";
import { Bell, BellRing, LoaderCircle, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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

export function NotificationCenter({ userId }: { userId: string }) {
  const [events, setEvents] = useState<NotificationEvent[]>([]);
  const [readIds, setReadIds] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState(false);
  const openRef = useRef(false);
  const [loading, setLoading] = useState(true);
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
    const nextEvents = (eventRows ?? []) as NotificationEvent[];
    const nextReadIds = new Set<string>(
      (readRows ?? []).map((row: { notification_id: string }) => row.notification_id),
    );
    if (openRef.current) {
      const unreadEvents = nextEvents.filter((event) => !nextReadIds.has(event.id));
      unreadEvents.forEach((event) => nextReadIds.add(event.id));
      if (unreadEvents.length) {
        void supabase.from("notification_reads").upsert(
          unreadEvents.map((event) => ({ notification_id: event.id, user_id: userId })),
        );
      }
    }
    setEvents(nextEvents);
    setReadIds(nextReadIds);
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

  async function markRead(notificationId: string) {
    const supabase = getBrowserSupabase();
    if (!supabase || readIds.has(notificationId)) return;
    setReadIds((current) => new Set(current).add(notificationId));
    await supabase
      .from("notification_reads")
      .upsert({ notification_id: notificationId, user_id: userId });
  }

  const markVisibleRead = useCallback(async () => {
    const supabase = getBrowserSupabase();
    if (!supabase) return;
    const unreadEvents = events.filter((event) => !readIds.has(event.id));
    if (!unreadEvents.length) return;
    setReadIds((current) => {
      const next = new Set(current);
      unreadEvents.forEach((event) => next.add(event.id));
      return next;
    });
    await supabase.from("notification_reads").upsert(
      unreadEvents.map((event) => ({ notification_id: event.id, user_id: userId })),
    );
  }, [events, readIds, userId]);

  function togglePanel() {
    const next = !open;
    openRef.current = next;
    setOpen(next);
    if (next && !loading) void markVisibleRead();
  }

  function closePanel() {
    openRef.current = false;
    setOpen(false);
  }

  return (
    <div className="notification-center">
      <button
        type="button"
        className="notification-button"
        onClick={togglePanel}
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
            <button className="icon-button" type="button" onClick={closePanel} aria-label="Close notifications">
              <X size={19} />
            </button>
          </div>

          <div className="notification-list-head">
            <strong>Recent activity</strong>
            <span>Seen automatically</span>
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
                    closePanel();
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
