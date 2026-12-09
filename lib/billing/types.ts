import type { Plan, SubscriptionStatus } from "@prisma/client";

export type CheckoutRequest = {
  organizationId: string;
  organizationName: string;
  contactEmail: string | null;
  plan: Plan;
  billingCustomerId: string | null;
  successUrl: string;
  cancelUrl: string;
};

export type CheckoutResult =
  | { kind: "redirect"; url: string }
  | { kind: "unavailable"; reason: string };

export interface BillingProvider {
  readonly id: string;
  createCheckout(request: CheckoutRequest): Promise<CheckoutResult>;
}

export type BillingEventType =
  | "subscription.activated"
  | "subscription.renewed"
  | "subscription.past_due"
  | "subscription.canceled";

export type BillingEvent = {
  type: BillingEventType;
  organizationId?: string;
  customerId?: string;
  subscriptionId?: string;
  plan?: Plan;
  currentPeriodEnd?: string;
};

export const statusForEvent: Record<BillingEventType, SubscriptionStatus> = {
  "subscription.activated": "ACTIVE",
  "subscription.renewed": "ACTIVE",
  "subscription.past_due": "PAST_DUE",
  "subscription.canceled": "CANCELED",
};
