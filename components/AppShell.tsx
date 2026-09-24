"use client";

import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import {
  BarChart3,
  BedDouble,
  BookOpen,
  CalendarDays,
  ChevronDown,
  CircleUserRound,
  CloudDownload,
  House,
  Menu,
  Plus,
  Settings,
  ShieldCheck,
  Smartphone,
  Users,
  X,
} from "lucide-react";
import { REALTIME_SUBSCRIBE_STATES } from "@supabase/supabase-js";
import { useEffect, useState } from "react";
import { getBrowserSupabase } from "@/lib/supabase/client";
import { NotificationCenter } from "@/components/NotificationCenter";

type AppShellProps = {
  children: React.ReactNode;
  profile: {
    id: string;
    full_name?: string | null;
    email: string;
    role: "owner_admin" | "booking_staff" | "owner_viewer";
  };
};

const navigation = [
  { href: "/", label: "Home", icon: House },
  { href: "/calendar", label: "Calendar", icon: CalendarDays },
  { href: "/bookings", label: "Bookings", icon: BookOpen },
  { href: "/agents", label: "Agents", icon: Users },
  { href: "/reports", label: "Owner reports", icon: BarChart3, ownerOnly: true },
];

const liveSyncTables = [
  "bookings",
  "booking_units",
  "guest_payment_transactions",
  "commission_payment_transactions",
  "agents",
  "confirmation_versions",
  "resort_settings",
  "units",
  "profiles",
] as const;

type LiveSyncStatus = "connecting" | "live" | "offline";

export function AppShell({ children, profile }: AppShellProps) {
  const path = usePathname();
  const router = useRouter();
  const [mobileMenu, setMobileMenu] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [pendingHref, setPendingHref] = useState("");
  const [liveSyncStatus, setLiveSyncStatus] = useState<LiveSyncStatus>(
    process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
      ? "connecting"
      : "offline",
  );
  const isOwner = profile.role !== "booking_staff";
  const isNavigating = Boolean(pendingHref && pendingHref !== path);

  const pageTitle = path.startsWith("/bookings/new")
    ? "New booking"
    : path.startsWith("/settings")
      ? "Settings"
      : path.startsWith("/admin")
        ? "Administration"
        : navigation.find((item) => (item.href === "/" ? path === "/" : path.startsWith(item.href)))
          ?.label ?? "Samara CRM";

  useEffect(() => {
    const timer = window.setTimeout(() => {
      navigation
        .filter((item) => !item.ownerOnly || isOwner)
        .forEach((item) => router.prefetch(item.href));
      router.prefetch("/settings");
      if (profile.role === "owner_admin") router.prefetch("/admin");
      router.prefetch("/bookings/new");
    }, 150);
    return () => window.clearTimeout(timer);
  }, [isOwner, profile.role, router]);

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const routes = ["/", "/calendar", "/bookings"];
    if (isOwner) routes.push("/reports");
    let lastRefresh = 0;
    const refreshOfflineCache = (force = false) => {
      if (!navigator.onLine || (!force && Date.now() - lastRefresh < 5 * 60 * 1000)) return;
      lastRefresh = Date.now();
      void navigator.serviceWorker.ready.then((registration) => {
        registration.active?.postMessage({
          type: "CACHE_PRIVATE_ROUTES",
          userId: profile.id,
          routes,
        });
      });
    };
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") refreshOfflineCache();
    };
    const refreshWhenOnline = () => refreshOfflineCache(true);
    const refreshForNewWorker = () => refreshOfflineCache(true);
    refreshOfflineCache();
    window.addEventListener("online", refreshWhenOnline);
    window.addEventListener("samara-service-worker-ready", refreshForNewWorker);
    window.addEventListener("samara-refresh-offline-cache", refreshForNewWorker);
    document.addEventListener("visibilitychange", refreshWhenVisible);
    return () => {
      window.removeEventListener("online", refreshWhenOnline);
      window.removeEventListener("samara-service-worker-ready", refreshForNewWorker);
      window.removeEventListener("samara-refresh-offline-cache", refreshForNewWorker);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, [isOwner, profile.id]);

  useEffect(() => {
    if (profile.role === "owner_viewer") return;
    let lastRun = 0;
    const processWhatsAppQueue = () => {
      if (!navigator.onLine || document.visibilityState !== "visible") return;
      if (Date.now() - lastRun < 4 * 60 * 1000) return;
      lastRun = Date.now();
      void fetch("/api/whatsapp/pump", { method: "POST" }).catch(() => undefined);
    };
    const initial = window.setTimeout(processWhatsAppQueue, 15_000);
    const interval = window.setInterval(processWhatsAppQueue, 5 * 60 * 1000);
    const whenVisible = () => processWhatsAppQueue();
    window.addEventListener("online", processWhatsAppQueue);
    document.addEventListener("visibilitychange", whenVisible);
    return () => {
      window.clearTimeout(initial);
      window.clearInterval(interval);
      window.removeEventListener("online", processWhatsAppQueue);
      document.removeEventListener("visibilitychange", whenVisible);
    };
  }, [profile.role]);

  useEffect(() => {
    if (!mobileMenu && !accountOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setMobileMenu(false);
      setAccountOpen(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [accountOpen, mobileMenu]);

  useEffect(() => {
    const supabase = getBrowserSupabase();
    if (!supabase) return;

    let refreshTimer: number | undefined;
    const refreshSoon = () => {
      window.clearTimeout(refreshTimer);
      refreshTimer = window.setTimeout(() => router.refresh(), 350);
    };
    const channel = supabase.channel("samara-app-live-sync");
    const fallbackPoll = window.setInterval(refreshSoon, 30000);

    liveSyncTables.forEach((table) => {
      channel.on(
        "postgres_changes",
        { event: "*", schema: "public", table },
        refreshSoon,
      );
    });

    channel.subscribe((status: REALTIME_SUBSCRIBE_STATES) => {
      if (status === REALTIME_SUBSCRIBE_STATES.SUBSCRIBED) setLiveSyncStatus("live");
      if (
        status === REALTIME_SUBSCRIBE_STATES.CHANNEL_ERROR
        || status === REALTIME_SUBSCRIBE_STATES.TIMED_OUT
        || status === REALTIME_SUBSCRIBE_STATES.CLOSED
      ) {
        setLiveSyncStatus(navigator.onLine ? "connecting" : "offline");
      }
    });

    const handleOnline = () => setLiveSyncStatus("connecting");
    const handleOffline = () => setLiveSyncStatus("offline");
    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        refreshSoon();
      }
    };
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      window.clearTimeout(refreshTimer);
      window.clearInterval(fallbackPoll);
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      document.removeEventListener("visibilitychange", handleVisibility);
      void supabase.removeChannel(channel);
    };
  }, [router]);

  function startNavigation(href: string) {
    if (href === path) return;
    setPendingHref(href);
    window.setTimeout(() => {
      setPendingHref((current) => current === href ? "" : current);
    }, 6000);
  }

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">Skip to main content</a>
      <aside className="sidebar" aria-label="Primary navigation">
        <Link href="/" className="sidebar-logo" aria-label="Samara CRM home">
          <img
            src="/brand/svg/color-variants/logo-wordmark-white.svg"
            alt="Samara"
          />
        </Link>
        <nav className="side-nav">
          {navigation
            .filter((item) => !item.ownerOnly || isOwner)
            .map((item) => {
              const active = item.href === "/" ? path === "/" : path.startsWith(item.href);
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  prefetch
                  aria-current={active ? "page" : undefined}
                  className={active || (isNavigating && pendingHref === item.href) ? "nav-link active" : "nav-link"}
                  onClick={() => startNavigation(item.href)}
                >
                  <Icon size={19} />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          <div className="nav-divider" />
          <Link
            href="/settings"
            prefetch
            aria-current={path.startsWith("/settings") ? "page" : undefined}
            className={path.startsWith("/settings") || (isNavigating && pendingHref === "/settings") ? "nav-link active" : "nav-link"}
            onClick={() => startNavigation("/settings")}
          >
            <Settings size={19} />
            <span>Settings</span>
          </Link>
          {profile.role === "owner_admin" && (
            <Link
              href="/admin"
              prefetch
              aria-current={path.startsWith("/admin") ? "page" : undefined}
              className={path.startsWith("/admin") || (isNavigating && pendingHref === "/admin") ? "nav-link active" : "nav-link"}
              onClick={() => startNavigation("/admin")}
            >
              <ShieldCheck size={19} />
              <span>Administration</span>
            </Link>
          )}
        </nav>
        <div className="sidebar-foot">
          <LiveSyncBadge status={liveSyncStatus} timezone />
        </div>
      </aside>

      <div className="app-main">
        <div className={isNavigating ? "navigation-progress active" : "navigation-progress"} aria-hidden="true" />
        <header className="topbar">
          <button className="icon-button mobile-only" onClick={() => setMobileMenu(true)} aria-label="Open menu">
            <Menu size={22} />
          </button>
          <div>
            <p className="eyebrow">Samara Resort · Vythiri</p>
            <h1 className="topbar-title">{pageTitle}</h1>
          </div>
          <div className="topbar-actions">
            <div className="mobile-live-sync">
              <LiveSyncBadge status={liveSyncStatus} />
            </div>
            <NotificationCenter userId={profile.id} />
            <Link className="button button-primary desktop-action" href="/bookings/new" prefetch onClick={() => startNavigation("/bookings/new")}>
              <Plus size={18} />
              New booking
            </Link>
            <div className="account-wrap">
              <button className="account-button" onClick={() => setAccountOpen(!accountOpen)} aria-expanded={accountOpen} aria-haspopup="menu" aria-label="Open account menu">
                <CircleUserRound size={24} />
                <span>
                  <strong>{profile.full_name || profile.email.split("@")[0]}</strong>
                  <small>{roleLabel(profile.role)}</small>
                </span>
                <ChevronDown size={16} />
              </button>
              {accountOpen && (
                <div className="account-menu" role="menu">
                  <p role="presentation">{profile.email}</p>
                  <button
                    className="account-install-action"
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setAccountOpen(false);
                      window.dispatchEvent(new Event("samara-open-install-prompt"));
                    }}
                  >
                    <Smartphone size={16} aria-hidden="true" />
                    Install app
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    disabled={liveSyncStatus === "offline"}
                    title={liveSyncStatus === "offline" ? "Reconnect to update saved pages" : "Download the latest core pages to this device"}
                    onClick={() => {
                      setAccountOpen(false);
                      window.dispatchEvent(new Event("samara-refresh-offline-cache"));
                    }}
                  >
                    <CloudDownload size={16} aria-hidden="true" />
                    Update offline cache
                  </button>
                  <a
                    href="/auth/signout"
                    role="menuitem"
                    onClick={() => {
                      navigator.serviceWorker?.controller?.postMessage({ type: "CLEAR_PRIVATE_CACHE" });
                      localStorage.removeItem("samara-offline-ready");
                      localStorage.removeItem("samara-last-online");
                    }}
                  >
                    Sign out
                  </a>
                </div>
              )}
            </div>
          </div>
        </header>
        <main className="page-content" id="main-content" tabIndex={-1} key={path}>{children}</main>
      </div>

      <nav className="bottom-nav" aria-label="Mobile navigation">
        <MobileNavLink href="/" label="Home" icon={House} active={path === "/"} pending={pendingHref === "/"} onNavigate={startNavigation} />
        <MobileNavLink href="/calendar" label="Calendar" icon={CalendarDays} active={path.startsWith("/calendar")} pending={pendingHref === "/calendar"} onNavigate={startNavigation} />
        <Link
          href="/bookings/new"
          prefetch
          className={isNavigating && pendingHref === "/bookings/new" ? "bottom-create is-opening" : "bottom-create"}
          aria-label="New booking"
          onClick={() => startNavigation("/bookings/new")}
        >
          <Plus size={26} />
        </Link>
        <MobileNavLink href="/bookings" label="Bookings" icon={BedDouble} active={path.startsWith("/bookings") && !path.includes("/new")} pending={pendingHref === "/bookings"} onNavigate={startNavigation} />
        {isOwner ? (
          <MobileNavLink href="/reports" label="Owner report" icon={BarChart3} active={path.startsWith("/reports")} pending={pendingHref === "/reports"} onNavigate={startNavigation} />
        ) : (
          <MobileNavLink href="/agents" label="Agents" icon={Users} active={path.startsWith("/agents")} pending={pendingHref === "/agents"} onNavigate={startNavigation} />
        )}
      </nav>

      {mobileMenu && (
        <div className="mobile-drawer-backdrop" onClick={() => setMobileMenu(false)}>
          <aside
            className="mobile-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Navigation menu"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mobile-drawer-head">
              <img src="/brand/svg/color-variants/logo-wordmark-primary.svg" alt="Samara" />
              <button className="icon-button" onClick={() => setMobileMenu(false)} aria-label="Close menu">
                <X size={22} />
              </button>
            </div>
            {navigation
              .filter((item) => !item.ownerOnly || isOwner)
              .map((item) => {
                const Icon = item.icon;
                return (
                  <Link key={item.href} href={item.href} prefetch className="drawer-link" onClick={() => { setMobileMenu(false); startNavigation(item.href); }}>
                    <Icon size={20} /> {item.label}
                  </Link>
                );
              })}
            <Link href="/settings" prefetch className="drawer-link" onClick={() => { setMobileMenu(false); startNavigation("/settings"); }}>
              <Settings size={20} /> Settings
            </Link>
            {profile.role === "owner_admin" && (
              <Link href="/admin" prefetch className="drawer-link" onClick={() => { setMobileMenu(false); startNavigation("/admin"); }}>
                <ShieldCheck size={20} /> Administration
              </Link>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}

function LiveSyncBadge({
  status,
  timezone = false,
}: {
  status: LiveSyncStatus;
  timezone?: boolean;
}) {
  const label =
    status === "live"
      ? "Live"
      : status === "offline"
        ? "Offline"
        : "Connecting";
  return (
    <div
      className={`live-sync-badge live-sync-${status}`}
      role="status"
      title={
        status === "live"
          ? "Changes from other devices update automatically"
          : status === "offline"
            ? "Live updates are paused until the connection returns"
            : "Connecting to live updates"
      }
    >
      <span className="live-dot" aria-hidden="true" />
      <span>{timezone ? `Asia/Kolkata · ${label}` : label}</span>
    </div>
  );
}

function MobileNavLink({
  href,
  label,
  icon: Icon,
  active,
  pending,
  onNavigate,
}: {
  href: string;
  label: string;
  icon: typeof House;
  active: boolean;
  pending: boolean;
  onNavigate: (href: string) => void;
}) {
  return (
    <Link
      href={href}
      prefetch
      aria-current={active ? "page" : undefined}
      className={active || pending ? "bottom-link active" : "bottom-link"}
      onClick={() => onNavigate(href)}
    >
      <Icon size={21} />
      <span>{label}</span>
    </Link>
  );
}

function roleLabel(role: AppShellProps["profile"]["role"]) {
  if (role === "owner_admin") return "Owner / Admin";
  if (role === "owner_viewer") return "Owner viewer";
  return "Booking staff";
}
