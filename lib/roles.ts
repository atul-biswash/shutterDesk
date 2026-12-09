import type { Role } from "@prisma/client";

export const ADMIN_ROLES: readonly Role[] = ["SUPER_ADMIN", "ADMIN"];
export const STAFF_ROLES: readonly Role[] = ["SUPER_ADMIN", "ADMIN", "OFFICE"];
export const ASSIGNABLE_ROLES: readonly Role[] = ["ADMIN", "OFFICE", "PHOTOGRAPHER"];

export const isAdminRole = (role: Role | undefined | null): boolean =>
  !!role && ADMIN_ROLES.includes(role);

export const isStaffRole = (role: Role | undefined | null): boolean =>
  !!role && STAFF_ROLES.includes(role);

export const isSuperAdmin = (role: Role | undefined | null): boolean =>
  role === "SUPER_ADMIN";
