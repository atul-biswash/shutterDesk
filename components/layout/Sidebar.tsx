"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession, signOut } from "next-auth/react";
import {
  LayoutDashboard,
  Calendar,
  FileText,
  Camera,
  Wallet,
  UserCog,
  Settings,
  LogOut,
  Building2,
  CreditCard,
  Globe,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { getInitials } from "@/lib/constants";
import type { Role } from "@prisma/client";
import { isAdminRole, isStaffRole, isSuperAdmin } from "@/lib/roles";
import { BRAND_NAME } from "@/lib/brand";
import { CalotypeLogo } from "@/components/brand/Logo";
import { ThemeToggle } from "@/components/theme/ThemeToggle";

type NavItem = {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  matchExact?: boolean;
  adminOnly?: boolean;
  superAdminOnly?: boolean;
};

type RoleConfig = {
  label: string;
  description: string;
  nav: NavItem[];
};

const roleConfigs: Record<"admin" | "photographer", RoleConfig> = {
  admin: {
    label: "Admin View",
    description: "Studio Manager",
    nav: [
      { label: "Dashboard", href: "/admin", icon: LayoutDashboard, matchExact: true },
      { label: "Events", href: "/admin/events", icon: Calendar },
      { label: "Invoices", href: "/admin/invoices", icon: FileText },
      { label: "Finances", href: "/admin/finances", icon: Wallet },
      { label: "Photographers", href: "/admin/photographers", icon: Camera },
      { label: "Users", href: "/admin/users", icon: UserCog, adminOnly: true },
      { label: "Studio Settings", href: "/settings", icon: Building2, adminOnly: true },
      { label: "Billing", href: "/billing", icon: CreditCard, adminOnly: true },
      { label: "Platform", href: "/platform", icon: Globe, superAdminOnly: true },
    ],
  },
  photographer: {
    label: "Photographer View",
    description: "My Workspace",
    nav: [
      { label: "Dashboard", href: "/photographer", icon: LayoutDashboard, matchExact: true },
      { label: "My Schedule", href: "/photographer/schedule", icon: Calendar },
      { label: "Earnings", href: "/photographer/earnings", icon: Wallet },
    ],
  },
};

function detectPortal(
  pathname: string,
  role: Role | undefined
): keyof typeof roleConfigs {
  if (pathname.startsWith("/photographer")) return "photographer";
  if (pathname.startsWith("/admin")) return "admin";
  return isStaffRole(role) ? "admin" : "photographer";
}

export function Sidebar() {
  const pathname = usePathname();
  const { data: session } = useSession();

  const userRole = session?.user?.role;
  const currentPortal = detectPortal(pathname, userRole);
  const isOfficeStaff = userRole === "OFFICE";
  const baseConfig = roleConfigs[currentPortal];
  const config =
    currentPortal === "admin" && isOfficeStaff
      ? { ...baseConfig, label: "Office View", description: "Office Staff" }
      : baseConfig;
  const portalLinks = [
    {
      label: isOfficeStaff ? "Office" : "Admin",
      href: "/admin",
      role: "admin" as const,
    },
    {
      label: "Photographer",
      href: "/photographer",
      role: "photographer" as const,
    },
  ];

  const userName = session?.user?.name || session?.user?.email?.split("@")[0] || "User";
  const userEmail = session?.user?.email || "";
  const userInitials = getInitials(userName);
  const canSwitchPortals = isStaffRole(userRole);
  const studioName = session?.user?.organizationName;
  const homeHref = isStaffRole(userRole) ? "/admin" : "/photographer";
  const onAccount = pathname.startsWith("/account");

  const isNavActive = (item: NavItem) => {
    if (item.matchExact) return pathname === item.href;
    return pathname === item.href || pathname.startsWith(item.href + "/");
  };

  const handleSignOut = () => {
    signOut({ callbackUrl: "/auth/signin", redirect: true });
  };

  return (
    <aside className="fixed left-0 top-0 h-screen w-60 bg-surface border-r border-border flex flex-col z-40 print:hidden">
      <div className="px-5 pt-5 pb-4">
        <Link
          href={homeHref}
          aria-label={`${BRAND_NAME} home`}
          className="inline-flex rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
        >
          <CalotypeLogo size="sm" />
        </Link>
      </div>

      <div className="px-3 pb-2">
        <div className="flex items-center gap-3 rounded-lg border border-border-subtle bg-surface-raised/70 px-3 py-2.5">
          <div className="w-8 h-8 rounded-md bg-brand-subtle border border-brand/20 flex items-center justify-center shrink-0">
            <span className="text-[11px] font-semibold font-sans text-brand">
              {studioName ? getInitials(studioName) : "—"}
            </span>
          </div>
          <div className="min-w-0">
            <p className="text-sm font-sans font-medium text-text-primary truncate leading-tight">
              {studioName ?? "Your studio"}
            </p>
            <p className="flex items-center gap-1.5 text-[10px] font-sans uppercase tracking-widest text-text-muted mt-1">
              <span className="w-1.5 h-1.5 rounded-full bg-brand shrink-0" />
              {config.label}
            </p>
          </div>
        </div>
      </div>

      <nav className="flex-1 px-3 py-3 space-y-0.5 overflow-y-auto">
        <p className="text-[10px] font-sans text-text-muted uppercase tracking-widest px-3 pb-2 pt-1">
          {config.description}
        </p>
        {config.nav
          .filter(
            (item) =>
              (!item.adminOnly || isAdminRole(userRole)) &&
              (!item.superAdminOnly || isSuperAdmin(userRole))
          )
          .map((item) => {
            const Icon = item.icon;
            const isActive = isNavActive(item);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "relative flex items-center gap-3 px-3 py-2 rounded-md text-sm font-sans font-medium transition-colors duration-150 group",
                  isActive
                    ? "bg-brand-subtle text-brand"
                    : "text-text-secondary hover:text-text-primary hover:bg-surface-hover"
                )}
              >
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute -left-3 top-1.5 bottom-1.5 w-[3px] rounded-r-full bg-brand"
                  />
                )}
                <Icon
                  className={cn(
                    "w-4 h-4 shrink-0 transition-colors",
                    isActive
                      ? "text-brand"
                      : "text-text-muted group-hover:text-text-secondary"
                  )}
                  strokeWidth={1.75}
                />
                <span className="flex-1">{item.label}</span>
              </Link>
            );
          })}
      </nav>

      {canSwitchPortals && (
        <div className="px-3 pb-4">
          <p className="text-[10px] font-sans text-text-muted uppercase tracking-widest px-3 pb-2">
            Switch View
          </p>
          <div className="grid grid-cols-2 gap-0.5 rounded-md border border-border bg-surface-raised p-0.5">
            {portalLinks.map((link) => {
              const isActive = currentPortal === link.role;
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  aria-current={isActive ? "page" : undefined}
                  className={cn(
                    "rounded-[6px] px-2 py-1.5 text-center text-[11px] font-sans font-medium transition-colors",
                    isActive
                      ? "bg-surface text-text-primary shadow-card"
                      : "text-text-muted hover:text-text-primary"
                  )}
                >
                  {link.label}
                </Link>
              );
            })}
          </div>
        </div>
      )}

      <div className="px-3 py-3 border-t border-border space-y-2">
        <div className="flex items-center gap-3 px-2 py-1">
          <div className="w-8 h-8 rounded-full bg-brand/20 border border-brand/30 flex items-center justify-center shrink-0">
            <span className="text-[10px] font-semibold font-sans text-brand">
              {userInitials}
            </span>
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-xs font-medium font-sans text-text-primary truncate">
              {userName}
            </p>
            <p className="text-[10px] font-sans text-text-muted truncate">
              {userEmail}
            </p>
          </div>
          <Link
            href="/account"
            aria-label="Account settings"
            title="Account settings"
            aria-current={onAccount ? "page" : undefined}
            className={cn(
              "w-7 h-7 rounded-md flex items-center justify-center shrink-0 transition-colors",
              onAccount
                ? "text-brand bg-brand-subtle"
                : "text-text-muted hover:text-text-primary hover:bg-surface-hover"
            )}
          >
            <Settings className="w-3.5 h-3.5" strokeWidth={1.75} />
          </Link>
        </div>
        <div className="flex items-center justify-between gap-2 px-1">
          <ThemeToggle />
          <button
            type="button"
            onClick={handleSignOut}
            className="inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-sans text-text-secondary hover:text-red-expense hover:bg-red-expense-subtle transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" strokeWidth={1.75} />
            Sign out
          </button>
        </div>
      </div>
    </aside>
  );
}
