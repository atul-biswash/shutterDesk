import type { Plan, SubscriptionStatus } from "@prisma/client";

export const TRIAL_LENGTH_DAYS = 14;
export const GRACE_PERIOD_DAYS = 7;

const DAY_MS = 24 * 60 * 60 * 1000;

export type SubscriptionSnapshot = {
  subscriptionStatus: SubscriptionStatus;
  trialEndsAt: Date | string | number | null;
  currentPeriodEnd: Date | string | number | null;
};

export type SubscriptionAccess = "full" | "read_only";

const toTime = (value: Date | string | number | null): number | null => {
  if (value === null || value === undefined) return null;
  const time = new Date(value).getTime();
  return Number.isNaN(time) ? null : time;
};

export function trialEndDate(from: Date = new Date()): Date {
  return new Date(from.getTime() + TRIAL_LENGTH_DAYS * DAY_MS);
}

export function subscriptionEndsAt(
  snapshot: SubscriptionSnapshot
): number | null {
  return snapshot.subscriptionStatus === "TRIALING"
    ? toTime(snapshot.trialEndsAt)
    : toTime(snapshot.currentPeriodEnd);
}

export function getSubscriptionAccess(
  status: SubscriptionStatus,
  endsAt: number | null,
  now: number = Date.now()
): SubscriptionAccess {
  const graceEndsAt =
    endsAt === null ? null : endsAt + GRACE_PERIOD_DAYS * DAY_MS;

  switch (status) {
    case "TRIALING":
      return endsAt !== null && endsAt > now ? "full" : "read_only";
    case "ACTIVE":
    case "PAST_DUE":
      return graceEndsAt === null || graceEndsAt > now ? "full" : "read_only";
    default:
      return "read_only";
  }
}

export function getOrganizationAccess(
  snapshot: SubscriptionSnapshot,
  now: number = Date.now()
): SubscriptionAccess {
  return getSubscriptionAccess(
    snapshot.subscriptionStatus,
    subscriptionEndsAt(snapshot),
    now
  );
}

export function daysRemaining(
  endsAt: number | null,
  now: number = Date.now()
): number | null {
  if (endsAt === null) return null;
  return Math.max(0, Math.ceil((endsAt - now) / DAY_MS));
}

export type PlanDefinition = {
  id: Plan;
  name: string;
  monthlyPrice: number;
  maxTeamMembers: number | null;
  description: string;
  features: string[];
};

export const PLANS: Record<Plan, PlanDefinition> = {
  STARTER: {
    id: "STARTER",
    name: "Starter",
    monthlyPrice: 1500,
    maxTeamMembers: 5,
    description: "For solo photographers and small crews getting organised.",
    features: [
      "Up to 5 team members",
      "Unlimited events & invoices",
      "Branded A4 invoices",
      "Email invoice delivery",
    ],
  },
  PRO: {
    id: "PRO",
    name: "Pro",
    monthlyPrice: 3500,
    maxTeamMembers: 15,
    description: "For growing studios running several shoots a week.",
    features: [
      "Up to 15 team members",
      "Everything in Starter",
      "Photographer payout tracking",
      "Monthly financial dashboards",
    ],
  },
  STUDIO: {
    id: "STUDIO",
    name: "Studio",
    monthlyPrice: 7500,
    maxTeamMembers: null,
    description: "For established agencies with large teams.",
    features: [
      "Unlimited team members",
      "Everything in Pro",
      "Priority support",
      "Early access to new features",
    ],
  },
};

export const PLAN_ORDER: Plan[] = ["STARTER", "PRO", "STUDIO"];

export const subscriptionStatusLabel: Record<SubscriptionStatus, string> = {
  TRIALING: "Trial",
  ACTIVE: "Active",
  PAST_DUE: "Past due",
  CANCELED: "Canceled",
};
