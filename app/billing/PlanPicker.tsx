"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Check, CheckCircle2, Loader2 } from "lucide-react";
import type { Plan, SubscriptionStatus } from "@prisma/client";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { formatBDT } from "@/lib/currency";
import { PLANS, PLAN_ORDER } from "@/lib/subscription";
import { changePlan } from "@/lib/actions";

export function PlanPicker({
  currentPlan,
  status,
  onActiveTrial,
}: {
  currentPlan: Plan;
  status: SubscriptionStatus;
  onActiveTrial: boolean;
}) {
  const router = useRouter();
  const [pendingPlan, setPendingPlan] = useState<Plan | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const choose = (plan: Plan) => {
    setError(null);
    setNotice(null);
    setPendingPlan(plan);

    startTransition(async () => {
      const result = await changePlan(plan);
      setPendingPlan(null);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      if (result.redirectUrl) {
        window.location.href = result.redirectUrl;
        return;
      }
      setNotice(`Your trial now includes the ${PLANS[plan].name} plan.`);
      router.refresh();
    });
  };

  const currentIndex = PLAN_ORDER.indexOf(currentPlan);

  const actionLabel = (plan: Plan) => {
    if (plan === currentPlan) {
      return status === "ACTIVE" || onActiveTrial ? "Current plan" : "Renew";
    }
    if (onActiveTrial) return `Try ${PLANS[plan].name}`;
    return PLAN_ORDER.indexOf(plan) > currentIndex ? "Upgrade" : "Switch";
  };

  return (
    <div className="space-y-4">
      {error && (
        <div className="flex items-start gap-2 px-3 py-2.5 rounded-md bg-red-expense-subtle border border-red-expense/30 text-red-expense">
          <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" strokeWidth={2} />
          <p className="text-xs font-sans leading-relaxed">{error}</p>
        </div>
      )}
      {notice && (
        <div className="flex items-center gap-2 px-3 py-2.5 rounded-md bg-green-profit-subtle border border-green-profit/30 text-green-profit">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />
          <p className="text-xs font-sans">{notice}</p>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {PLAN_ORDER.map((planId) => {
          const plan = PLANS[planId];
          const isCurrent = planId === currentPlan;
          const isLocked =
            isCurrent && (status === "ACTIVE" || onActiveTrial);
          return (
            <Card
              key={planId}
              className={cn(
                "border-border transition-all duration-200 hover:shadow-card-hover hover:-translate-y-0.5",
                isCurrent && "border-amber/40 shadow-amber-sm"
              )}
            >
              <CardContent className="p-6 flex flex-col h-full gap-4">
                <div className="flex items-center justify-between">
                  <p className="font-serif text-xl text-text-primary">
                    {plan.name}
                  </p>
                  {isCurrent && <Badge>Current</Badge>}
                </div>
                <div>
                  <span className="font-serif text-3xl text-text-primary">
                    {formatBDT(plan.monthlyPrice)}
                  </span>
                  <span className="text-xs font-sans text-text-muted ml-1">
                    / month
                  </span>
                </div>
                <p className="text-xs font-sans text-text-secondary leading-relaxed">
                  {plan.description}
                </p>
                <ul className="space-y-2 flex-1">
                  {plan.features.map((feature) => (
                    <li
                      key={feature}
                      className="flex items-start gap-2 text-xs font-sans text-text-secondary"
                    >
                      <Check
                        className="w-3.5 h-3.5 text-amber shrink-0 mt-0.5"
                        strokeWidth={2}
                      />
                      {feature}
                    </li>
                  ))}
                </ul>
                <Button
                  variant={isCurrent ? "outline" : "default"}
                  disabled={isLocked || isPending}
                  onClick={() => choose(planId)}
                >
                  {pendingPlan === planId && (
                    <Loader2 className="w-4 h-4 animate-spin" strokeWidth={2} />
                  )}
                  {actionLabel(planId)}
                </Button>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
