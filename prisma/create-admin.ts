import { PrismaClient, Plan, Role, SubscriptionStatus } from "@prisma/client";
import bcrypt from "bcryptjs";
import { trialEndDate } from "../lib/subscription";

const prisma = new PrismaClient();

const slugify = (value: string) =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);

async function main() {
  const email = (process.env.ADMIN_EMAIL ?? "").trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD ?? "";
  const name = (process.env.ADMIN_NAME ?? "Admin").trim();
  const studioName = (process.env.STUDIO_NAME ?? "").trim();
  const studioSlug = slugify(process.env.STUDIO_SLUG ?? studioName);
  const superAdmin = process.env.SUPER_ADMIN === "true";

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    console.error("Set ADMIN_EMAIL to a valid email address.");
    process.exit(1);
  }
  if (password.length < 12 || password.length > 72) {
    console.error("Set ADMIN_PASSWORD to a password of 12 to 72 characters.");
    process.exit(1);
  }
  if (!studioName || !studioSlug) {
    console.error("Set STUDIO_NAME to the name of the studio this admin owns.");
    process.exit(1);
  }

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    console.error(`A user with email ${email} already exists. Nothing changed.`);
    process.exit(1);
  }

  const slugTaken = await prisma.organization.findUnique({
    where: { slug: studioSlug },
  });
  if (slugTaken) {
    console.error(`A studio with slug ${studioSlug} already exists. Set STUDIO_SLUG.`);
    process.exit(1);
  }

  const hashed = await bcrypt.hash(password, 12);

  await prisma.$transaction(async (tx) => {
    const organization = await tx.organization.create({
      data: {
        name: studioName,
        slug: studioSlug,
        email,
        plan: superAdmin ? Plan.STUDIO : Plan.STARTER,
        subscriptionStatus: superAdmin
          ? SubscriptionStatus.ACTIVE
          : SubscriptionStatus.TRIALING,
        trialEndsAt: superAdmin ? null : trialEndDate(),
      },
    });

    await tx.user.create({
      data: {
        name,
        email,
        password: hashed,
        role: superAdmin ? Role.SUPER_ADMIN : Role.ADMIN,
        organizationId: organization.id,
      },
    });
  });

  console.log(
    `Created ${superAdmin ? "platform super admin" : "studio admin"} ${email} for studio "${studioName}" (${studioSlug}).`
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
