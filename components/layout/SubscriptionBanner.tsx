"use client";

import Link from "next/link";
import { useSession } from "next-auth/react";
import { AlertTriangle, Clock } from "lucide-react";
import { cn } from "@/lib/utils";
import { isAdminRole } from "@/lib/roles";
import { daysRemaining, getSubscriptionAccess } from "@/lib/subscription";

export function SubscriptionBanner() {
  const { data: session } = useSession();
  const user = session?.user;
  if (!user?.subscriptionStatus) return null;

  const access = getSubscriptionAccess(
    user.subscriptionStatus,
    user.subscriptionEndsAt ?? null
  );
  const isAdmin = isAdminRole(user.role);
  const remaining = daysRemaining(user.subscriptionEndsAt ?? null);

  let tone: "warning" | "danger" | null = null;
  let message = "";

  if (access === "read_only") {
    tone = "danger";
    message = isAdmin
      ? "Your studio is in read-only mode because the subscription has ended. Renew to keep creating events, invoices and payments."
      : "Your studio is in read-only mode. Ask your studio admin to renew the subscription.";
  } else if (user.subscriptionStatus === "PAST_DUE") {
    tone = "danger";
    message = "Your last payment failed. Update billing to avoid losing access.";
  } else if (user.subscriptionStatus === "TRIALING" && isAdmin) {
    tone = "warning";
    message =
      remaining === null
        ? "You are on a free trial."
        : `Free trial — ${remaining} day${remaining === 1 ? "" : "s"} left.`;
  }

  if (!tone) return null;

  const Icon = tone === "danger" ? AlertTriangle : Clock;

  return (
    <div
      className={cn(
        "flex items-center gap-3 px-6 py-2.5 border-b text-xs font-sans print:hidden",
        tone === "danger"
          ? "bg-red-expense-subtle border-red-expense/30 text-red-expense"
          : "bg-warning-subtle border-warning/30 text-warning"
      )}
    >
      <Icon className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />
      <p className="flex-1 leading-relaxed">{message}</p>
      {isAdmin && (
        <Link
          href="/billing"
          className="shrink-0 font-semibold underline-offset-2 hover:underline"
        >
          {tone === "warning" ? "Choose a plan" : "Go to Billing"}
        </Link>
      )}
    </div>
  );
}
