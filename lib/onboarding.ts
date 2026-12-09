"use server";

import { headers } from "next/headers";
import bcrypt from "bcryptjs";
import { Prisma, Role, SubscriptionStatus, Plan } from "@prisma/client";
import { prisma } from "@/lib/db";
import { isRateLimited, recordFailure } from "@/lib/rate-limit";
import { trialEndDate } from "@/lib/subscription";

const BCRYPT_ROUNDS = 10;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type RegisterStudioInput = {
  studioName: string;
  studioEmail?: string;
  studioPhone?: string;
  studioAddress?: string;
  adminName: string;
  adminEmail: string;
  password: string;
};

export type RegisterStudioResult =
  | { ok: true; organizationSlug: string }
  | { ok: false; error: string };

const clean = (value: unknown): string =>
  typeof value === "string" ? value.trim() : "";

const slugify = (value: string) =>
  value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40) || "studio";

const randomSuffix = () => Math.random().toString(36).slice(2, 7);

async function availableSlug(name: string) {
  const base = slugify(name);
  const taken = await prisma.organization.findUnique({
    where: { slug: base },
    select: { id: true },
  });
  return taken ? `${base}-${randomSuffix()}` : base;
}

async function clientKey() {
  const list = await headers();
  const forwarded = list.get("x-forwarded-for")?.split(",")[0]?.trim();
  return `register:${forwarded || list.get("x-real-ip") || "unknown"}`;
}

export async function registerStudio(
  input: RegisterStudioInput
): Promise<RegisterStudioResult> {
  const limitKey = await clientKey();
  if (isRateLimited(limitKey)) {
    return {
      ok: false,
      error: "Too many sign-up attempts. Please try again in 15 minutes.",
    };
  }

  const studioName = clean(input?.studioName);
  const studioEmail = clean(input?.studioEmail).toLowerCase();
  const studioPhone = clean(input?.studioPhone);
  const studioAddress = clean(input?.studioAddress);
  const adminName = clean(input?.adminName);
  const adminEmail = clean(input?.adminEmail).toLowerCase();
  const password = typeof input?.password === "string" ? input.password : "";

  if (!studioName || !adminName || !adminEmail || !password) {
    return { ok: false, error: "Fill in all required fields." };
  }
  if (studioName.length > 120 || adminName.length > 120) {
    return { ok: false, error: "Names must be 120 characters or fewer." };
  }
  if (!EMAIL_PATTERN.test(adminEmail)) {
    return { ok: false, error: "Enter a valid email address." };
  }
  if (studioEmail && !EMAIL_PATTERN.test(studioEmail)) {
    return { ok: false, error: "Enter a valid studio email address." };
  }
  if (studioPhone.length > 40 || studioAddress.length > 300) {
    return { ok: false, error: "Studio contact details are too long." };
  }
  if (password.length < 8) {
    return { ok: false, error: "Password must be at least 8 characters." };
  }
  if (password.length > 72) {
    return { ok: false, error: "Password must be 72 characters or fewer." };
  }

  recordFailure(limitKey);

  const existing = await prisma.user.findUnique({
    where: { email: adminEmail },
    select: { id: true },
  });
  if (existing) {
    return { ok: false, error: "An account with this email already exists." };
  }

  const hashed = await bcrypt.hash(password, BCRYPT_ROUNDS);
  const slug = await availableSlug(studioName);

  try {
    const organization = await prisma.$transaction(async (tx) => {
      const created = await tx.organization.create({
        data: {
          name: studioName,
          slug,
          email: studioEmail || adminEmail,
          phone: studioPhone || null,
          address: studioAddress || null,
          currency: "BDT",
          plan: Plan.STARTER,
          subscriptionStatus: SubscriptionStatus.TRIALING,
          trialEndsAt: trialEndDate(),
        },
        select: { id: true, slug: true },
      });

      await tx.user.create({
        data: {
          name: adminName,
          email: adminEmail,
          password: hashed,
          role: Role.ADMIN,
          organizationId: created.id,
        },
      });

      return created;
    });

    return { ok: true, organizationSlug: organization.slug };
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      return {
        ok: false,
        error: "That email or studio name is already registered. Try again.",
      };
    }
    console.error("Studio registration failed", e);
    return { ok: false, error: "Could not create your studio. Please try again." };
  }
}
