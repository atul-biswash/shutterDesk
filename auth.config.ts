import type { NextAuthConfig } from "next-auth";
import type { Role, SubscriptionStatus } from "@prisma/client";

export default {
  pages: {
    signIn: "/auth/signin",
  },
  session: {
    strategy: "jwt",
    maxAge: 60 * 60 * 24 * 7,
  },
  providers: [],
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.id = user.id as string;
        token.role = user.role;
        token.pwv = user.pwv ?? 0;
        token.organizationId = user.organizationId;
        token.organizationName = user.organizationName;
        token.subscriptionStatus = user.subscriptionStatus;
        token.subscriptionEndsAt = user.subscriptionEndsAt;
      }
      return token;
    },
    async session({ session, token }) {
      if (token && session.user) {
        session.user.id = token.id as string;
        session.user.role = token.role as Role;
        session.user.organizationId = token.organizationId as string;
        session.user.organizationName = token.organizationName as string;
        session.user.subscriptionStatus =
          token.subscriptionStatus as SubscriptionStatus;
        session.user.subscriptionEndsAt =
          (token.subscriptionEndsAt as number | null | undefined) ?? null;
      }
      return session;
    },
  },
} satisfies NextAuthConfig;
