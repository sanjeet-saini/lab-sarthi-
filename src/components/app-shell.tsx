"use client";
import {
  hasPlatformPermission,
  sectionPermission,
} from "@/lib/platform-permissions";
import { AppLink } from "@/components/app-link";
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { useDrawer } from "./use-drawer";
import {
  Activity,
  LayoutDashboard,
  Users,
  FlaskConical,
  ClipboardList,
  FileCheck,
  FileText,
  Wallet,
  Settings,
  Menu,
  Plus,
  ArrowUpRight,
  LogOut,
  Building2,
  Handshake,
  ShieldCheck,
  Stethoscope,
  TestTubes,
  Search,
} from "lucide-react";
import {ProfileMenu} from "./mobile-install";
import { Brand, ThemeToggle } from "./ui";
const labNavigation = [
  ["Overview", "/", LayoutDashboard, "patients.view"],
  ["Register patient", "/patients/register", Plus, "patients.register"],
  ["Sample collection", "/samples", TestTubes, "samples.collect"],
  ["Result entry", "/reports/entry", ClipboardList, "test-results.enter"],
  ["Pathologist review", "/reports/review", FileCheck, "reviews.approve"],
  ["Reports", "/reports", FileText, "reports.view"],
  ["Workflow queue", "/workflow", Activity, "workflow.manage"],
  ["Patients", "/patients", Users, "patients.view"],
  ["Doctors", "/doctors", Stethoscope, "doctors.manage"],
  ["Billing", "/billing", FileText, "invoices.manage"],
  ["Test catalogue", "/tests", FlaskConical, "tests.manage"],
  ["Wallet", "/settings/wallet", Wallet, "wallet.view"],
  ["Settings", "/settings/lab", Settings, "settings.manage"],
  ["Settings", "/settings/staff", Settings, "users.manage"],
  ["Settings", "/settings/activity", Settings, "audit.view"],
] as const;
const adminNavigation = [
  ["Overview", "/admin", LayoutDashboard],
  ["Labs", "/admin/labs", Building2],
  ["Resellers", "/admin/resellers", Handshake],
  ["Platform users", "/admin/users", Users],
  ["Wallets", "/admin/wallets", Wallet],
  ["Pricing", "/admin/pricing", Wallet],
  ["Pricing", "/admin/reseller-pricing", Wallet],
  ["Leads", "/admin/leads", Users],
  ["Delete requests", "/admin/delete-requests", ShieldCheck],
  ["Roles", "/admin/roles", ShieldCheck],
  ["Audit log", "/admin/audit", ShieldCheck],
  ["Platform settings", "/admin/settings", Settings],
] as const;
export function getAccentTextColor(accent: string): string {
  if (!/^#[a-f\d]{6}$/i.test(accent)) return "#ffffff";
  const [red, green, blue] = [1, 3, 5].map((index) =>
    parseInt(accent.slice(index, index + 2), 16),
  );
  return 0.299 * red + 0.587 * green + 0.114 * blue > 170
    ? "#102a32"
    : "#ffffff";
}
export function AppShell({
  children,
  section,
  title,
  subtitle,
  admin = false,
  name,
  role,
  labName,
}: {
  children: React.ReactNode;
  section: string;
  title: string;
  subtitle?: string;
  admin?: boolean;
  name: string;
  role: string;
  labName?: string;
}) {
  const [trial, setTrial] = useState<{
    status: string;
    daysLeft: number;
    whatsappHref: string;
  } | null>(null);
  const [labPermissions,setLabPermissions]=useState<string[]>([]);
  const [platformGrants, setGrants] = useState<string[]>([]);
  const [accountCode, setAccountCode] = useState("");
  const [menu, setMenu] = useState(false);
  const drawer = useRef<HTMLElement>(null);
  const closeMenu = useCallback(() => setMenu(false), []);
  useDrawer(menu, closeMenu, drawer, "(max-width: 1023px)");
  const [accent, setAccent] = useState<string>();
  useEffect(() => {
    const refresh = () =>
      fetch("/api/auth/session", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{}",
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (data) {
            setTrial(data.trial ?? null);
            setLabPermissions(data.labPermissions ?? []);
            setGrants(data.platformGrants ?? []);
            setAccountCode(data.accountCode ?? "");
          }
        })
        .catch(() => undefined);
    void refresh();
    const timer = setInterval(refresh, 5 * 60 * 1000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (admin) return;
    const controller = new AbortController();
    fetch("/api/branding", { cache: "no-store", signal: controller.signal })
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (
          typeof data?.accent === "string" &&
          /^#[a-f\d]{6}$/i.test(data.accent)
        )
          setAccent(data.accent);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [admin]);
  const nav = admin
    ? adminNavigation.filter(([, href]) => {
        if (href === "/admin") return true;
        if (href === "/admin/reseller-pricing") return role === "reseller";
        if (href === "/admin/pricing" && role === "reseller") return false;
        return hasPlatformPermission(
          { platformRole: role, platformGrants },
          sectionPermission[href.slice(7)],
        );
      })
    : labNavigation.filter(([, href, , permission])=>labPermissions.includes(permission) && (href!=="/settings/staff"||!labPermissions.includes("settings.manage")) && (href!=="/settings/activity"||(!labPermissions.includes("settings.manage")&&!labPermissions.includes("users.manage"))));
  const brandingStyle = accent
    ? ({
        "--accent": accent,
        "--on-accent": getAccentTextColor(accent),
      } as CSSProperties)
    : undefined;
  async function logout() {
    await fetch("/api/auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "logout" }),
    });
    location.assign("/login");
  }
  return (
    <div className="app-shell" style={brandingStyle}>
      <aside
        id="app-navigation"
        ref={drawer}
        className={`sidebar ${menu ? "open" : ""}`}
      >
        <div className="sidebar-brand">
          <Brand />
          <button
            className="mobile-menu icon-button"
            aria-label="Close menu"
            onClick={() => setMenu(false)}
          >
            ×
          </button>
        </div>
        <div className="workspace-tag">
          <span className="status-dot" />
          {admin ? "PLATFORM WORKSPACE" : (labName ?? "LAB WORKSPACE")}
        </div>
        <nav
          aria-label="Main navigation"
          onClick={(e) => {
            if ((e.target as HTMLElement).closest("a")) closeMenu();
          }}
        >
          {nav.map(([label, href, Icon], i) => (
            <AppLink
              key={href}
              href={href}
              aria-current={section === href ? "page" : undefined}
              className={section === href ? "active" : ""}
            >
              <Icon size={18} />
              <span>{label}</span>
              {!admin && i > 0 && i < 6 && (
                <small>{i.toString().padStart(2, "0")}</small>
              )}
            </AppLink>
          ))}
        </nav>
        <div className="sidebar-foot">
          <ShieldCheck size={16} />
          <span>
            {admin
              ? "Connected care starts here."
              : "A little clarity. A lot of care."}
          </span>
        </div>
        <footer>
          Powered by
          <br />
          <strong>Tech Guru IT Solutions</strong>
        </footer>
      </aside>
      {menu && (
        <button
          className="menu-backdrop"
          aria-label="Close navigation"
          onClick={() => setMenu(false)}
        />
      )}
      <div className="app-main">
        <header className="topbar">
          <div className="topbar-context">
            <button
              className="mobile-menu icon-button"
              aria-label="Open navigation"
              aria-expanded={menu}
              aria-controls="app-navigation"
              onClick={() => setMenu(true)}
            >
              <Menu size={20} />
            </button>
            <span className="muted">
              {admin ? "Administration" : (labName ?? "My laboratory")}
            </span>
            <span className="topbar-separator">/</span>
            <span>{title}</span>
          </div>
          <div className="topbar-tools">
            <ThemeToggle />
            <ProfileMenu name={name} role={role} accountCode={accountCode}/>
            <button
              className="icon-button"
              aria-label="Sign out"
              onClick={logout}
            >
              <LogOut size={17} />
            </button>
          </div>
        </header>
        <main className="content">
          <header className="page-heading">
            <div>
              <div className="eyebrow">
                {admin ? "LAB SARTHI · PLATFORM" : "LAB SARTHI · WORKSPACE"}
              </div>
              <h1>{title}</h1>
              {subtitle && <p>{subtitle}</p>}
            </div>
            {!admin && section !== "/patients/register" && (
              <AppLink className="primary button" href="/patients/register">
                <Plus size={16} />
                Register patient
                <ArrowUpRight size={15} />
              </AppLink>
            )}
          </header>
          {trial && (
            <section className="trial-banner" role="status">
              <strong>
                {trial.status === "trial_expired"
                  ? "Your trial has ended. Recharge your wallet to continue."
                  : `Free trial: ${trial.daysLeft} days left`}
              </strong>
              <AppLink className="button" href="/settings/wallet">
                Recharge wallet
              </AppLink>
              {trial.whatsappHref && (
                <AppLink className="button" href={trial.whatsappHref}>
                  WhatsApp
                </AppLink>
              )}
            </section>
          )}
          {admin &&
            (hasPlatformPermission(
              { platformRole: role, platformGrants },
              "labs.view",
            ) ||
              hasPlatformPermission(
                { platformRole: role, platformGrants },
                "resellers.view",
              )) && (
              <form className="toolbar" action="/admin/search" method="get">
                <label>
                  Find a customer or reseller
                  <input
                    name="q"
                    type="search"
                    required
                    placeholder="Account ID or name"
                  />
                </label>
                <button type="submit">Find account</button>
              </form>
            )}
          {children}
        </main>
        <footer className="workspace-footer">
          Powered by <strong>Tech Guru IT Solutions</strong>
        </footer>
      </div>
    </div>
  );
}
