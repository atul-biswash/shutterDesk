import { Prisma, type Plan } from "@prisma/client";
import { prisma } from "@/lib/db";
import { PLANS, getOrganizationAccess } from "@/lib/subscription";
import { getBillingProvider } from "./providers";
import { statusForEvent, type BillingEvent } from "./types";

export type PlanChangeResult =
  | { kind: "updated" }
  | { kind: "redirect"; url: string }
  | { kind: "rejected"; reason: string };

const appUrl = () =>
  (process.env.NEXT_PUBLIC_APP_URL || process.env.AUTH_URL || "").replace(
    /\/$/,
    ""
  );

export async function startPlanChange(
  organizationId: string,
  plan: Plan
): Promise<PlanChangeResult> {
  const organization = await prisma.organization.findUnique({
    where: { id: organizationId },
    select: {
      id: true,
      name: true,
      email: true,
      plan: true,
      subscriptionStatus: true,
      trialEndsAt: true,
      currentPeriodEnd: true,
      billingCustomerId: true,
    },
  });
  if (!organization) return { kind: "rejected", reason: "Studio not found." };

  const limit = PLANS[plan].maxTeamMembers;
  if (limit !== null) {
    const activeMembers = await prisma.user.count({
      where: { organizationId, active: true },
    });
    if (activeMembers > limit) {
      return {
        kind: "rejected",
        reason: `The ${PLANS[plan].name} plan allows ${limit} active team members and you have ${activeMembers}. Deactivate accounts first.`,
      };
    }
  }

  const onActiveTrial =
    organization.subscriptionStatus === "TRIALING" &&
    getOrganizationAccess(organization) === "full";

  if (onActiveTrial) {
    if (organization.plan !== plan) {
      await prisma.organization.update({
        where: { id: organizationId },
        data: { plan },
      });
    }
    return { kind: "updated" };
  }

  if (organization.subscriptionStatus === "ACTIVE" && organization.plan === plan) {
    return { kind: "rejected", reason: "You are already on this plan." };
  }

  const checkout = await getBillingProvider().createCheckout({
    organizationId,
    organizationName: organization.name,
    contactEmail: organization.email,
    plan,
    billingCustomerId: organization.billingCustomerId,
    successUrl: `${appUrl()}/billing?checkout=success`,
    cancelUrl: `${appUrl()}/billing?checkout=canceled`,
  });

  return checkout.kind === "redirect"
    ? { kind: "redirect", url: checkout.url }
    : { kind: "rejected", reason: checkout.reason };
}

export async function applyBillingEvent(event: BillingEvent) {
  const lookup: Prisma.OrganizationWhereInput[] = [];
  if (event.subscriptionId) {
    lookup.push({ billingSubscriptionId: event.subscriptionId });
  }
  if (event.customerId) lookup.push({ billingCustomerId: event.customerId });
  if (event.organizationId) lookup.push({ id: event.organizationId });
  if (lookup.length === 0) return { applied: false as const };

  const organization = await prisma.organization.findFirst({
    where: { OR: lookup },
    select: { id: true },
  });
  if (!organization) return { applied: false as const };

  const periodEnd = event.currentPeriodEnd
    ? new Date(event.currentPeriodEnd)
    : null;

  await prisma.organization.update({
    where: { id: organization.id },
    data: {
      subscriptionStatus: statusForEvent[event.type],
      ...(event.plan ? { plan: event.plan } : {}),
      ...(periodEnd && !Number.isNaN(periodEnd.getTime())
        ? { currentPeriodEnd: periodEnd }
        : {}),
      ...(event.customerId ? { billingCustomerId: event.customerId } : {}),
      ...(event.subscriptionId
        ? { billingSubscriptionId: event.subscriptionId }
        : {}),
    },
  });

  return { applied: true as const, organizationId: organization.id };
}
