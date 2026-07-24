"use client";

import { usePathname } from "next/navigation";
import Link from "next/link";
import {
  BarChart3,
  BedDouble,
  BookOpen,
  CalendarDays,
  ChevronDown,
  CircleUserRound,
  House,
  Menu,
  MoreHorizontal,
  Plus,
  Settings,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import { useState } from "react";

type AppShellProps = {
  children: React.ReactNode;
  profile: {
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

export function AppShell({ children, profile }: AppShellProps) {
  const path = usePathname();
  const [mobileMenu, setMobileMenu] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const isOwner = profile.role !== "booking_staff";

  const pageTitle =
    navigation.find((item) => (item.href === "/" ? path === "/" : path.startsWith(item.href)))
      ?.label ?? (path.includes("/new") ? "New booking" : "Samara CRM");

  return (
    <div className="app-shell">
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
                <Link key={item.href} href={item.href} className={active ? "nav-link active" : "nav-link"}>
                  <Icon size={19} />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          <div className="nav-divider" />
          <Link href="/settings" className={path.startsWith("/settings") ? "nav-link active" : "nav-link"}>
            <Settings size={19} />
            <span>Settings</span>
          </Link>
          {profile.role === "owner_admin" && (
            <Link href="/admin" className={path.startsWith("/admin") ? "nav-link active" : "nav-link"}>
              <ShieldCheck size={19} />
              <span>Administration</span>
            </Link>
          )}
        </nav>
        <div className="sidebar-foot">
          <div className="live-dot" />
          <span>Asia/Kolkata · Live</span>
        </div>
      </aside>

      <div className="app-main">
        <header className="topbar">
          <button className="icon-button mobile-only" onClick={() => setMobileMenu(true)} aria-label="Open menu">
            <Menu size={22} />
          </button>
          <div>
            <p className="eyebrow">Samara Resort · Vythiri</p>
            <h1 className="topbar-title">{pageTitle}</h1>
          </div>
          <div className="topbar-actions">
            <Link className="button button-primary desktop-action" href="/bookings/new">
              <Plus size={18} />
              New booking
            </Link>
            <div className="account-wrap">
              <button className="account-button" onClick={() => setAccountOpen(!accountOpen)} aria-expanded={accountOpen}>
                <CircleUserRound size={24} />
                <span>
                  <strong>{profile.full_name || profile.email.split("@")[0]}</strong>
                  <small>{roleLabel(profile.role)}</small>
                </span>
                <ChevronDown size={16} />
              </button>
              {accountOpen && (
                <div className="account-menu">
                  <p>{profile.email}</p>
                  <a href="/auth/signout">Sign out</a>
                </div>
              )}
            </div>
          </div>
        </header>
        <main className="page-content">{children}</main>
      </div>

      <nav className="bottom-nav" aria-label="Mobile navigation">
        <MobileNavLink href="/" label="Home" icon={House} active={path === "/"} />
        <MobileNavLink href="/calendar" label="Calendar" icon={CalendarDays} active={path.startsWith("/calendar")} />
        <Link href="/bookings/new" className="bottom-create" aria-label="New booking">
          <Plus size={26} />
        </Link>
        <MobileNavLink href="/bookings" label="Bookings" icon={BedDouble} active={path.startsWith("/bookings") && !path.includes("/new")} />
        <button className="bottom-link" onClick={() => setMobileMenu(true)}>
          <MoreHorizontal size={21} />
          <span>More</span>
        </button>
      </nav>

      {mobileMenu && (
        <div className="mobile-drawer-backdrop" onClick={() => setMobileMenu(false)}>
          <aside className="mobile-drawer" onClick={(event) => event.stopPropagation()}>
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
                  <Link key={item.href} href={item.href} className="drawer-link" onClick={() => setMobileMenu(false)}>
                    <Icon size={20} /> {item.label}
                  </Link>
                );
              })}
            <Link href="/settings" className="drawer-link" onClick={() => setMobileMenu(false)}>
              <Settings size={20} /> Settings
            </Link>
            {profile.role === "owner_admin" && (
              <Link href="/admin" className="drawer-link" onClick={() => setMobileMenu(false)}>
                <ShieldCheck size={20} /> Administration
              </Link>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}

function MobileNavLink({
  href,
  label,
  icon: Icon,
  active,
}: {
  href: string;
  label: string;
  icon: typeof House;
  active: boolean;
}) {
  return (
    <Link href={href} className={active ? "bottom-link active" : "bottom-link"}>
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
