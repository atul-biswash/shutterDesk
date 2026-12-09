import NextAuth from "next-auth";
import type { Adapter } from "next-auth/adapters";
import Credentials from "next-auth/providers/credentials";
import { PrismaAdapter } from "@auth/prisma-adapter";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/db";
import { clearFailures, isRateLimited, recordFailure } from "@/lib/rate-limit";
import { subscriptionEndsAt } from "@/lib/subscription";
import authConfig from "./auth.config";

const organizationSelect = {
  id: true,
  name: true,
  subscriptionStatus: true,
  trialEndsAt: true,
  currentPeriodEnd: true,
} as const;

export const { auth, handlers, signIn, signOut } = NextAuth({
  ...authConfig,
  adapter: PrismaAdapter(prisma) as Adapter,
  callbacks: {
    ...authConfig.callbacks,
    async jwt(params) {
      const token = await authConfig.callbacks.jwt(params);
      if (params.user || !token?.id) return token;

      const current = await prisma.user.findUnique({
        where: { id: token.id as string },
        select: {
          role: true,
          active: true,
          passwordChangedAt: true,
          organization: { select: organizationSelect },
        },
      });
      if (!current || !current.active) return null;

      const currentVersion = current.passwordChangedAt?.getTime() ?? 0;
      if (currentVersion !== (token.pwv ?? 0)) return null;

      token.role = current.role;
      token.organizationId = current.organization.id;
      token.organizationName = current.organization.name;
      token.subscriptionStatus = current.organization.subscriptionStatus;
      token.subscriptionEndsAt = subscriptionEndsAt(current.organization);
      return token;
    },
  },
  providers: [
    Credentials({
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) {
          return null;
        }

        const email = String(credentials.email).trim().toLowerCase();
        const password = String(credentials.password);

        if (isRateLimited(email)) {
          return null;
        }

        const user = await prisma.user.findUnique({
          where: { email },
          include: { organization: { select: organizationSelect } },
        });

        if (!user || !user.password) {
          recordFailure(email);
          return null;
        }

        if (!user.active) {
          return null;
        }

        const isValid = await bcrypt.compare(password, user.password);

        if (!isValid) {
          recordFailure(email);
          return null;
        }

        clearFailures(email);

        return {
          id: user.id,
          email: user.email,
          name: user.name,
          image: user.image,
          role: user.role,
          pwv: user.passwordChangedAt?.getTime() ?? 0,
          organizationId: user.organization.id,
          organizationName: user.organization.name,
          subscriptionStatus: user.organization.subscriptionStatus,
          subscriptionEndsAt: subscriptionEndsAt(user.organization),
        };
      },
    }),
  ],
});
