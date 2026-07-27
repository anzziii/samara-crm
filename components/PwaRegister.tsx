"use client";

import { WifiOff } from "lucide-react";
import { useEffect, useState } from "react";

export function PwaRegister() {
  const [offline, setOffline] = useState(false);
  const [message, setMessage] = useState("");
  const [lastSynced, setLastSynced] = useState("");

  useEffect(() => {
    let messageTimer: number | undefined;
    const sync = () => {
      const isOffline = !navigator.onLine;
      setOffline(isOffline);
      document.body.classList.toggle("is-offline", isOffline);
      if (!isOffline) {
        const updated = new Date().toISOString();
        localStorage.setItem("samara-last-online", updated);
        setLastSynced(updated);
      }
    };
    const handleOnline = () => {
      sync();
      setMessage("Connection restored. Samara CRM is live again.");
      window.clearTimeout(messageTimer);
      messageTimer = window.setTimeout(() => setMessage(""), 4000);
    };
    const handleBlockedAction = (event: Event) => {
      if (navigator.onLine) return;
      event.preventDefault();
      event.stopPropagation();
      setMessage("Changes are unavailable offline. Reconnect and try again.");
    };
    const handleOfflineClick = (event: MouseEvent) => {
      if (navigator.onLine) return;
      const target = event.target instanceof Element ? event.target : null;
      const action = target?.closest("button, a");
      if (!action || action.classList.contains("offline-allowed")) return;
      if (action instanceof HTMLAnchorElement) {
        const url = new URL(action.href, window.location.href);
        if (url.origin !== window.location.origin) return;
        if (isReadOnlyOfflineRoute(url.pathname)) {
          event.preventDefault();
          window.location.assign(url.href);
          return;
        }
      }
      if (action.closest("#main-content")) handleBlockedAction(event);
    };

    const initialSync = window.setTimeout(() => {
      setLastSynced(localStorage.getItem("samara-last-online") || "");
      sync();
    }, 0);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", sync);
    document.addEventListener("submit", handleBlockedAction, true);
    document.addEventListener("click", handleOfflineClick, true);
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).then((registration) => registration.update()).catch(() => undefined);
    }
    return () => {
      window.clearTimeout(messageTimer);
      window.clearTimeout(initialSync);
      document.body.classList.remove("is-offline");
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", sync);
      document.removeEventListener("submit", handleBlockedAction, true);
      document.removeEventListener("click", handleOfflineClick, true);
    };
  }, []);

  return (
    <>
      {offline && (
        <div className="offline-banner" role="status" aria-live="polite">
          <WifiOff size={17} aria-hidden="true" />
          <span>
            <strong>Offline mode</strong> — showing saved information.
            {lastSynced ? ` Last online ${formatLastSynced(lastSynced)}.` : ""} Changes are disabled.
          </span>
        </div>
      )}
      {message && <div className="connection-toast" role="status" aria-live="polite">{message}</div>}
    </>
  );
}

function isReadOnlyOfflineRoute(pathname: string) {
  return pathname === "/"
    || pathname === "/calendar"
    || pathname === "/bookings"
    || pathname === "/reports"
    || /^\/bookings\/[^/]+$/.test(pathname);
}

function formatLastSynced(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}
