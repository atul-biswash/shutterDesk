CREATE TYPE "public"."SubscriptionStatus" AS ENUM ('TRIALING', 'ACTIVE', 'PAST_DUE', 'CANCELED');

CREATE TYPE "public"."Plan" AS ENUM ('STARTER', 'PRO', 'STUDIO');

ALTER TYPE "public"."Role" ADD VALUE 'SUPER_ADMIN' BEFORE 'ADMIN';

CREATE TABLE "public"."Organization" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "logoUrl" TEXT,
    "address" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "tagline" TEXT,
    "invoiceFooter" TEXT,
    "currency" TEXT NOT NULL DEFAULT 'BDT',
    "subscriptionStatus" "public"."SubscriptionStatus" NOT NULL DEFAULT 'TRIALING',
    "plan" "public"."Plan" NOT NULL DEFAULT 'STARTER',
    "trialEndsAt" TIMESTAMP(3),
    "currentPeriodEnd" TIMESTAMP(3),
    "billingCustomerId" TEXT,
    "billingSubscriptionId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Organization_pkey" PRIMARY KEY ("id")
);

INSERT INTO "public"."Organization" ("id", "name", "slug", "logoUrl", "address", "phone", "email", "tagline", "subscriptionStatus", "plan", "updatedAt")
SELECT 'org_legacy_default', 'Ambient Bliss', 'ambient-bliss', '/logo.png', E'House 16, Road 3/D, Sector 9\nUttara, Dhaka, Bangladesh', '+880 13 2945 6821', 'ambientblissbd@gmail.com', 'Photography Studio', 'ACTIVE', 'STUDIO', CURRENT_TIMESTAMP
WHERE EXISTS (SELECT 1 FROM "public"."User")
   OR EXISTS (SELECT 1 FROM "public"."Event")
   OR EXISTS (SELECT 1 FROM "public"."Payment");

ALTER TABLE "public"."User" ADD COLUMN "organizationId" TEXT;
ALTER TABLE "public"."Event" ADD COLUMN "organizationId" TEXT;
ALTER TABLE "public"."Invoice" ADD COLUMN "organizationId" TEXT;
ALTER TABLE "public"."InvoiceItem" ADD COLUMN "organizationId" TEXT;
ALTER TABLE "public"."Payment" ADD COLUMN "organizationId" TEXT;

UPDATE "public"."User" SET "organizationId" = 'org_legacy_default';
UPDATE "public"."Event" SET "organizationId" = 'org_legacy_default';
UPDATE "public"."Invoice" SET "organizationId" = 'org_legacy_default';
UPDATE "public"."InvoiceItem" SET "organizationId" = 'org_legacy_default';
UPDATE "public"."Payment" SET "organizationId" = 'org_legacy_default';

ALTER TABLE "public"."User" ALTER COLUMN "organizationId" SET NOT NULL;
ALTER TABLE "public"."Event" ALTER COLUMN "organizationId" SET NOT NULL;
ALTER TABLE "public"."Invoice" ALTER COLUMN "organizationId" SET NOT NULL;
ALTER TABLE "public"."InvoiceItem" ALTER COLUMN "organizationId" SET NOT NULL;
ALTER TABLE "public"."Payment" ALTER COLUMN "organizationId" SET NOT NULL;

DROP INDEX "public"."Event_status_idx";
DROP INDEX "public"."Event_date_idx";
DROP INDEX "public"."Invoice_status_idx";
DROP INDEX "public"."Payment_type_idx";
DROP INDEX "public"."Payment_date_idx";

CREATE UNIQUE INDEX "Organization_slug_key" ON "public"."Organization"("slug");
CREATE UNIQUE INDEX "Organization_billingCustomerId_key" ON "public"."Organization"("billingCustomerId");
CREATE UNIQUE INDEX "Organization_billingSubscriptionId_key" ON "public"."Organization"("billingSubscriptionId");
CREATE INDEX "Organization_subscriptionStatus_idx" ON "public"."Organization"("subscriptionStatus");
CREATE INDEX "User_organizationId_idx" ON "public"."User"("organizationId");
CREATE INDEX "User_organizationId_role_idx" ON "public"."User"("organizationId", "role");
CREATE INDEX "Event_organizationId_idx" ON "public"."Event"("organizationId");
CREATE INDEX "Event_organizationId_status_idx" ON "public"."Event"("organizationId", "status");
CREATE INDEX "Event_organizationId_date_idx" ON "public"."Event"("organizationId", "date");
CREATE INDEX "Invoice_organizationId_idx" ON "public"."Invoice"("organizationId");
CREATE INDEX "Invoice_organizationId_status_idx" ON "public"."Invoice"("organizationId", "status");
CREATE INDEX "Invoice_organizationId_createdAt_idx" ON "public"."Invoice"("organizationId", "createdAt");
CREATE INDEX "InvoiceItem_organizationId_idx" ON "public"."InvoiceItem"("organizationId");
CREATE INDEX "Payment_organizationId_idx" ON "public"."Payment"("organizationId");
CREATE INDEX "Payment_organizationId_type_date_idx" ON "public"."Payment"("organizationId", "type", "date");
CREATE INDEX "Payment_eventId_idx" ON "public"."Payment"("eventId");

ALTER TABLE "public"."User" ADD CONSTRAINT "User_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "public"."Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "public"."Event" ADD CONSTRAINT "Event_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "public"."Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "public"."Invoice" ADD CONSTRAINT "Invoice_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "public"."Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "public"."InvoiceItem" ADD CONSTRAINT "InvoiceItem_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "public"."Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "public"."Payment" ADD CONSTRAINT "Payment_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "public"."Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
