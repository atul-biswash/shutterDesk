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
  ChevronRight,
  Aperture,
  ArrowLeftRight,
  KeyRound,
  LogOut,
  Building2,
  CreditCard,
  Globe,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Separator } from "@/components/ui/separator";
import { getInitials } from "@/lib/constants";
import type { Role } from "@prisma/client";
import { isAdminRole, isStaffRole, isSuperAdmin } from "@/lib/roles";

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
      label: isOfficeStaff ? "Office Portal" : "Admin Portal",
      href: "/admin",
      role: "admin" as const,
    },
    {
      label: "Photographer Portal",
      href: "/photographer",
      role: "photographer" as const,
    },
  ];

  const userName = session?.user?.name || session?.user?.email?.split("@")[0] || "User";
  const userEmail = session?.user?.email || "";
  const userInitials = getInitials(userName);
  const canSwitchPortals = isStaffRole(userRole);
  const studioName = session?.user?.organizationName;

  const isNavActive = (item: NavItem) => {
    if (item.matchExact) return pathname === item.href;
    return pathname === item.href || pathname.startsWith(item.href + "/");
  };

  const handleSignOut = () => {
    signOut({ callbackUrl: "/auth/signin", redirect: true });
  };

  return (
    <aside className="fixed left-0 top-0 h-screen w-60 bg-surface border-r border-border flex flex-col z-40 print:hidden">
      <div className="flex items-center gap-3 px-5 py-5">
        <div className="flex items-center justify-center w-8 h-8 rounded-md bg-amber/10 border border-amber/30">
          <Aperture className="w-4 h-4 text-amber" strokeWidth={1.5} />
        </div>
        <div>
          <span className="font-serif text-lg text-text-primary leading-none block">
            ShutterDesk
          </span>
          <span className="text-[10px] text-text-muted font-sans uppercase tracking-widest">
            {config.description}
          </span>
          {studioName && (
            <span className="block text-[11px] text-amber font-sans truncate max-w-[150px] mt-0.5">
              {studioName}
            </span>
          )}
        </div>
      </div>

      <div className="px-5 pb-3">
        <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-md bg-amber-subtle border border-amber/20">
          <div className="w-1.5 h-1.5 rounded-full bg-amber animate-pulse" />
          <span className="text-[10px] font-sans font-semibold text-amber uppercase tracking-wider">
            {config.label}
          </span>
        </div>
      </div>

      <Separator />

      <nav className="flex-1 px-3 py-4 space-y-0.5 overflow-y-auto">
        <p className="text-[10px] font-sans text-text-muted uppercase tracking-widest px-3 pb-2 pt-1">
          Navigation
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
              className={cn(
                "flex items-center gap-3 px-3 py-2.5 rounded-md text-sm font-sans font-medium transition-all duration-150 group",
                isActive
                  ? "bg-amber/10 text-amber border border-amber/20 shadow-amber-sm"
                  : "text-text-secondary hover:text-text-primary hover:bg-surface-hover border border-transparent"
              )}
            >
              <Icon
                className={cn(
                  "w-4 h-4 shrink-0 transition-colors",
                  isActive
                    ? "text-amber"
                    : "text-text-muted group-hover:text-text-secondary"
                )}
                strokeWidth={1.75}
              />
              <span className="flex-1">{item.label}</span>
              {isActive && (
                <ChevronRight
                  className="w-3 h-3 text-amber/60"
                  strokeWidth={2}
                />
              )}
            </Link>
          );
        })}
      </nav>

      {canSwitchPortals && (
        <>
          <Separator />
          <div className="px-3 py-4 space-y-0.5">
            <div className="flex items-center justify-between px-3 pb-2">
              <p className="text-[10px] font-sans text-text-muted uppercase tracking-widest">
                Switch View
              </p>
              <ArrowLeftRight
                className="w-3 h-3 text-text-muted"
                strokeWidth={2}
              />
            </div>
            {portalLinks.map((link) => {
              const isActive = currentPortal === link.role;
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  className={cn(
                    "flex items-center gap-2 px-3 py-2 rounded-md text-xs font-sans transition-all duration-150",
                    isActive
                      ? "text-amber bg-amber-subtle/50"
                      : "text-text-muted hover:text-text-secondary hover:bg-surface-hover"
                  )}
                >
                  <span
                    className={cn(
                      "w-1.5 h-1.5 rounded-full shrink-0",
                      isActive ? "bg-amber" : "bg-surface-hover"
                    )}
                  />
                  {link.label}
                </Link>
              );
            })}
          </div>
        </>
      )}

      <div className="px-3 py-3 border-t border-border space-y-1">
        <div className="flex items-center gap-3 px-2 py-2 rounded-md">
          <div className="w-7 h-7 rounded-full bg-amber/20 border border-amber/30 flex items-center justify-center shrink-0">
            <span className="text-[10px] font-semibold font-sans text-amber">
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
        </div>
        <Link
          href="/account"
          className={cn(
            "w-full flex items-center gap-2.5 px-3 py-2 rounded-md text-xs font-sans transition-all",
            pathname.startsWith("/account")
              ? "text-amber bg-amber-subtle/50"
              : "text-text-secondary hover:text-text-primary hover:bg-surface-hover"
          )}
        >
          <KeyRound className="w-3.5 h-3.5" strokeWidth={1.75} />
          Account settings
        </Link>
        <button
          type="button"
          onClick={handleSignOut}
          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-md text-xs font-sans text-text-secondary hover:text-red-expense hover:bg-red-expense-subtle/50 transition-all"
        >
          <LogOut className="w-3.5 h-3.5" strokeWidth={1.75} />
          Sign out
        </button>
      </div>
    </aside>
  );
}
