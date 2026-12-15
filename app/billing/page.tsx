import { notFound } from "next/navigation";
import {
  CalendarClock,
  CreditCard,
  HardDrive,
  ShieldCheck,
  Users,
} from "lucide-react";
import { Header } from "@/components/layout/Header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { getOrganizationBilling } from "@/lib/data";
import { getAdminPageTenant } from "@/lib/tenant";
import { formatBDT } from "@/lib/currency";
import { formatDate } from "@/lib/constants";
import {
  GRACE_PERIOD_DAYS,
  PLANS,
  daysRemaining,
  getOrganizationAccess,
  subscriptionEndsAt,
  subscriptionStatusLabel,
} from "@/lib/subscription";
import { BRAND_NAME } from "@/lib/brand";
import { PlanPicker } from "./PlanPicker";
import { StorageMeter } from "@/components/gallery/StorageMeter";

const statusVariant = {
  TRIALING: "pending",
  ACTIVE: "success",
  PAST_DUE: "destructive",
  CANCELED: "destructive",
} as const;

const checkoutMessages: Record<string, string> = {
  success:
    "Payment received. Your subscription will update as soon as the payment provider confirms it.",
  canceled: "Checkout was canceled. Your plan has not changed.",
};

export default async function BillingPage({
  searchParams,
}: {
  searchParams: Promise<{ checkout?: string }>;
}) {
  const tenant = await getAdminPageTenant();
  const { checkout } = await searchParams;
  const billing = await getOrganizationBilling(tenant.organizationId);
  if (!billing) notFound();

  const access = getOrganizationAccess(billing);
  const endsAt = subscriptionEndsAt(billing);
  const remaining = daysRemaining(endsAt);
  const plan = PLANS[billing.plan];
  const onActiveTrial = billing.subscriptionStatus === "TRIALING" && access === "full";

  const periodLabel =
    billing.subscriptionStatus === "TRIALING"
      ? "Trial ends"
      : billing.subscriptionStatus === "CANCELED"
        ? "Access ended"
        : "Renews on";

  const periodValue = endsAt ? formatDate(new Date(endsAt)) : "—";
  const periodSub =
    billing.subscriptionStatus === "TRIALING"
      ? remaining
        ? `${remaining} day${remaining === 1 ? "" : "s"} left in your trial`
        : "Trial has ended"
      : billing.subscriptionStatus === "PAST_DUE"
        ? `${GRACE_PERIOD_DAYS}-day grace period after the due date`
        : endsAt
          ? "Billed monthly"
          : "No renewal date on file";

  const statCards = [
    {
      title: "Current Plan",
      value: plan.name,
      sub: `${formatBDT(plan.monthlyPrice)} per month`,
      icon: CreditCard,
    },
    {
      title: "Status",
      value: subscriptionStatusLabel[billing.subscriptionStatus],
      sub: access === "full" ? "Full access" : "Read-only access",
      icon: ShieldCheck,
      badge: true,
    },
    {
      title: periodLabel,
      value: periodValue,
      sub: periodSub,
      icon: CalendarClock,
    },
    {
      title: "Team Members",
      value: plan.maxTeamMembers
        ? `${billing.activeMembers} / ${plan.maxTeamMembers}`
        : `${billing.activeMembers}`,
      sub: plan.maxTeamMembers ? "Active seats used" : "Unlimited seats",
      icon: Users,
    },
  ];

  return (
    <div className="flex flex-col min-h-screen">
      <Header title="Billing" subtitle={`Your ${BRAND_NAME} subscription`} />

      <div className="flex-1 p-6 space-y-6">
        {checkout && checkoutMessages[checkout] && (
          <div className="px-4 py-3 rounded-md bg-surface-raised border border-border text-sm font-sans text-text-secondary opacity-0 animate-fade-in">
            {checkoutMessages[checkout]}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {statCards.map((stat, i) => {
            const Icon = stat.icon;
            return (
              <Card
                key={stat.title}
                className="opacity-0 animate-fade-in border-border transition-all duration-200 hover:shadow-card-hover hover:-translate-y-0.5"
                style={{ animationDelay: `${i * 80}ms` }}
              >
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-text-secondary">
                      {stat.title}
                    </CardTitle>
                    <div className="w-7 h-7 rounded-md flex items-center justify-center bg-brand-subtle border border-brand/20">
                      <Icon className="w-3.5 h-3.5 text-brand" strokeWidth={1.75} />
                    </div>
                  </div>
                </CardHeader>
                <CardContent>
                  {stat.badge ? (
                    <Badge
                      variant={statusVariant[billing.subscriptionStatus]}
                      className="text-sm px-2.5 py-0.5"
                    >
                      {stat.value}
                    </Badge>
                  ) : (
                    <span className="font-serif text-2xl leading-none text-text-primary">
                      {stat.value}
                    </span>
                  )}
                  <p className="text-[11px] font-sans text-text-muted mt-1.5">
                    {stat.sub}
                  </p>
                </CardContent>
              </Card>
            );
          })}
        </div>

        <Card className="border-border opacity-0 animate-fade-in-delay-1">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardTitle className="text-text-secondary">Gallery Storage</CardTitle>
              <div className="w-7 h-7 rounded-md flex items-center justify-center bg-brand-subtle border border-brand/20">
                <HardDrive className="w-3.5 h-3.5 text-brand" strokeWidth={1.75} />
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-2">
            <StorageMeter
              used={billing.storageUsedBytes}
              limit={billing.storageLimitBytes}
            />
            <p className="text-[11px] font-sans text-text-muted">
              Client gallery originals and previews count toward this limit. Expired galleries are cleaned up automatically.
            </p>
          </CardContent>
        </Card>

        <div className="opacity-0 animate-fade-in-delay-2 space-y-4">
          <div>
            <h2 className="font-serif text-2xl text-text-primary">
              {onActiveTrial ? "Choose your plan" : "Plans"}
            </h2>
            <p className="text-sm font-sans text-text-secondary mt-0.5">
              {onActiveTrial
                ? "Switch freely during your trial. You'll only be billed once the trial ends."
                : "Prices are per studio, billed monthly in Taka."}
            </p>
          </div>
          <PlanPicker
            currentPlan={billing.plan}
            status={billing.subscriptionStatus}
            onActiveTrial={onActiveTrial}
          />
        </div>
      </div>
    </div>
  );
}
