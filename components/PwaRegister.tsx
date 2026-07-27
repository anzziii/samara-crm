"use client";

import { WifiOff } from "lucide-react";
import { useEffect, useState } from "react";

export function PwaRegister() {
  const [offline, setOffline] = useState(false);
  const [cacheReady, setCacheReady] = useState(false);
  const [message, setMessage] = useState("");
  const [lastSynced, setLastSynced] = useState("");

  useEffect(() => {
    let messageTimer: number | undefined;
    let recoveringConnection = false;
    let cacheWasReady = localStorage.getItem("samara-offline-ready") === "true";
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
      recoveringConnection = true;
      sync();
      setMessage("Connection restored. Refreshing saved pages…");
      window.clearTimeout(messageTimer);
      messageTimer = window.setTimeout(() => setMessage(""), 4000);
    };
    const handleServiceWorkerMessage = (event: MessageEvent) => {
      if (event.data?.type !== "OFFLINE_CACHE_STATUS") return;
      const ready = Boolean(event.data.ready);
      const updated = typeof event.data.lastUpdated === "string" ? event.data.lastUpdated : "";
      setCacheReady(ready);
      localStorage.setItem("samara-offline-ready", ready ? "true" : "false");
      if (updated) {
        setLastSynced(updated);
        localStorage.setItem("samara-last-online", updated);
      }
      if (navigator.onLine && ready && (!cacheWasReady || recoveringConnection)) {
        setMessage(recoveringConnection ? "Back online. Saved pages are up to date." : "Saved pages are ready for offline use.");
        window.clearTimeout(messageTimer);
        messageTimer = window.setTimeout(() => setMessage(""), 3000);
      }
      cacheWasReady = ready;
      recoveringConnection = false;
    };
    const handleControllerChange = () => {
      navigator.serviceWorker.controller?.postMessage({ type: "GET_OFFLINE_CACHE_STATUS" });
      window.dispatchEvent(new Event("samara-service-worker-ready"));
    };
    const handleManualRefresh = () => {
      setMessage("Updating saved pages for offline use…");
      window.clearTimeout(messageTimer);
      messageTimer = window.setTimeout(() => setMessage(""), 5000);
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
      setCacheReady(localStorage.getItem("samara-offline-ready") === "true");
      sync();
    }, 0);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", sync);
    window.addEventListener("samara-refresh-offline-cache", handleManualRefresh);
    navigator.serviceWorker?.addEventListener("message", handleServiceWorkerMessage);
    navigator.serviceWorker?.addEventListener("controllerchange", handleControllerChange);
    document.addEventListener("submit", handleBlockedAction, true);
    document.addEventListener("click", handleOfflineClick, true);
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      navigator.serviceWorker
        .register("/sw.js", { scope: "/", updateViaCache: "none" })
        .then(async (registration) => {
          await registration.update();
          registration.active?.postMessage({ type: "GET_OFFLINE_CACHE_STATUS" });
          if ("storage" in navigator && "persist" in navigator.storage) {
            await navigator.storage.persist().catch(() => false);
          }
        })
        .catch(() => undefined);
    }
    return () => {
      window.clearTimeout(messageTimer);
      window.clearTimeout(initialSync);
      document.body.classList.remove("is-offline");
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", sync);
      window.removeEventListener("samara-refresh-offline-cache", handleManualRefresh);
      navigator.serviceWorker?.removeEventListener("message", handleServiceWorkerMessage);
      navigator.serviceWorker?.removeEventListener("controllerchange", handleControllerChange);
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
            <strong>Offline mode</strong> — {cacheReady ? "showing information saved on this device." : "only previously opened pages may be available."}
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
