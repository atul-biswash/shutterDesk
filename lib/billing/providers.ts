import type { BillingProvider } from "./types";
import { BRAND_NAME } from "@/lib/brand";

const unconfiguredProvider: BillingProvider = {
  id: "none",
  async createCheckout() {
    return {
      kind: "unavailable",
      reason:
        `Online payments are not connected yet. Contact ${BRAND_NAME} support to activate a paid plan.`,
    };
  },
};

const registry: Record<string, BillingProvider> = {
  none: unconfiguredProvider,
};

export function registerBillingProvider(provider: BillingProvider) {
  registry[provider.id] = provider;
}

export function getBillingProvider(): BillingProvider {
  const configured = (process.env.BILLING_PROVIDER ?? "none").toLowerCase();
  return registry[configured] ?? unconfiguredProvider;
}
