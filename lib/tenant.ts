import { redirect } from "next/navigation";
import type { Role } from "@prisma/client";
import { getSession } from "@/lib/session";
import { isAdminRole, isStaffRole, isSuperAdmin } from "@/lib/roles";
import { getSubscriptionAccess, type SubscriptionAccess } from "@/lib/subscription";

export class UnauthorizedError extends Error {}

export class SubscriptionInactiveError extends Error {}

export type TenantContext = {
  userId: string;
  role: Role;
  organizationId: string;
  organizationName: string;
  access: SubscriptionAccess;
  user: {
    id: string;
    name: string | null;
    email: string | null;
    role: Role;
  };
};

type GuardOptions = { allowReadOnly?: boolean };

async function loadTenant(): Promise<TenantContext | null> {
  const session = await getSession();
  const user = session?.user;
  if (!user?.id || !user.organizationId || !user.role) return null;

  return {
    userId: user.id,
    role: user.role,
    organizationId: user.organizationId,
    organizationName: user.organizationName,
    access: getSubscriptionAccess(
      user.subscriptionStatus,
      user.subscriptionEndsAt ?? null
    ),
    user: {
      id: user.id,
      name: user.name ?? null,
      email: user.email ?? null,
      role: user.role,
    },
  };
}

function enforce(
  tenant: TenantContext | null,
  allowed: (role: Role) => boolean,
  options: GuardOptions
): TenantContext {
  if (!tenant || !allowed(tenant.role)) {
    throw new UnauthorizedError("Unauthorized");
  }
  if (!options.allowReadOnly && tenant.access !== "full") {
    throw new SubscriptionInactiveError("Subscription inactive");
  }
  return tenant;
}

export async function requireUser(options: GuardOptions = {}) {
  return enforce(await loadTenant(), () => true, {
    allowReadOnly: true,
    ...options,
  });
}

export async function requireStaff(options: GuardOptions = {}) {
  return enforce(await loadTenant(), isStaffRole, options);
}

export async function requireAdmin(options: GuardOptions = {}) {
  return enforce(await loadTenant(), isAdminRole, options);
}

export async function requireSuperAdmin(options: GuardOptions = {}) {
  return enforce(await loadTenant(), isSuperAdmin, {
    allowReadOnly: true,
    ...options,
  });
}

export async function getPageTenant(): Promise<TenantContext> {
  const tenant = await loadTenant();
  if (!tenant) redirect("/auth/signin");
  return tenant;
}

export async function getStaffPageTenant(): Promise<TenantContext> {
  const tenant = await getPageTenant();
  if (!isStaffRole(tenant.role)) redirect("/photographer");
  return tenant;
}

export async function getAdminPageTenant(): Promise<TenantContext> {
  const tenant = await getPageTenant();
  if (!isAdminRole(tenant.role)) {
    redirect(isStaffRole(tenant.role) ? "/admin" : "/photographer");
  }
  return tenant;
}

export async function getSuperAdminPageTenant(): Promise<TenantContext> {
  const tenant = await getPageTenant();
  if (!isSuperAdmin(tenant.role)) redirect("/");
  return tenant;
}
