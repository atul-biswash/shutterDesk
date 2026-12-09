import type { Role, SubscriptionStatus } from "@prisma/client";
import type { DefaultSession } from "next-auth";

declare module "next-auth" {
  interface User {
    role: Role;
    pwv?: number;
    organizationId: string;
    organizationName: string;
    subscriptionStatus: SubscriptionStatus;
    subscriptionEndsAt: number | null;
  }

  interface Session {
    user: {
      id: string;
      role: Role;
      organizationId: string;
      organizationName: string;
      subscriptionStatus: SubscriptionStatus;
      subscriptionEndsAt: number | null;
    } & DefaultSession["user"];
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    id: string;
    role: Role;
    pwv?: number;
    organizationId: string;
    organizationName: string;
    subscriptionStatus: SubscriptionStatus;
    subscriptionEndsAt: number | null;
  }
}
