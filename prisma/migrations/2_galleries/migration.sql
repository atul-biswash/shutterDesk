CREATE TYPE "public"."GalleryStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'EXPIRED');

ALTER TABLE "public"."Organization" ADD COLUMN     "defaultGalleryExpiryDays" INTEGER NOT NULL DEFAULT 45,
ADD COLUMN     "storageLimitBytes" BIGINT NOT NULL DEFAULT 26843545600,
ADD COLUMN     "storageUsedBytes" BIGINT NOT NULL DEFAULT 0;

CREATE TABLE "public"."Gallery" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "pinCode" TEXT,
    "status" "public"."GalleryStatus" NOT NULL DEFAULT 'DRAFT',
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "allowDownload" BOOLEAN NOT NULL DEFAULT true,
    "requirePaidInvoice" BOOLEAN NOT NULL DEFAULT false,
    "coverPhotoId" TEXT,
    "viewCount" INTEGER NOT NULL DEFAULT 0,
    "downloadCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Gallery_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "public"."GalleryPhoto" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "galleryId" TEXT NOT NULL,
    "originalKey" TEXT NOT NULL,
    "previewKey" TEXT NOT NULL,
    "filename" TEXT NOT NULL,
    "sizeBytes" BIGINT NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "isClientFavorite" BOOLEAN NOT NULL DEFAULT false,
    "uploadedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GalleryPhoto_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Gallery_eventId_key" ON "public"."Gallery"("eventId");

CREATE UNIQUE INDEX "Gallery_slug_key" ON "public"."Gallery"("slug");

CREATE INDEX "Gallery_organizationId_idx" ON "public"."Gallery"("organizationId");

CREATE INDEX "Gallery_status_expiresAt_idx" ON "public"."Gallery"("status", "expiresAt");

CREATE INDEX "GalleryPhoto_organizationId_idx" ON "public"."GalleryPhoto"("organizationId");

CREATE INDEX "GalleryPhoto_galleryId_idx" ON "public"."GalleryPhoto"("galleryId");

CREATE INDEX "GalleryPhoto_galleryId_sortOrder_idx" ON "public"."GalleryPhoto"("galleryId", "sortOrder");

CREATE INDEX "GalleryPhoto_uploadedById_idx" ON "public"."GalleryPhoto"("uploadedById");

ALTER TABLE "public"."Gallery" ADD CONSTRAINT "Gallery_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "public"."Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "public"."Gallery" ADD CONSTRAINT "Gallery_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "public"."Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "public"."GalleryPhoto" ADD CONSTRAINT "GalleryPhoto_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "public"."Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "public"."GalleryPhoto" ADD CONSTRAINT "GalleryPhoto_galleryId_fkey" FOREIGN KEY ("galleryId") REFERENCES "public"."Gallery"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "public"."GalleryPhoto" ADD CONSTRAINT "GalleryPhoto_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "public"."User"("id") ON DELETE NO ACTION ON UPDATE CASCADE;
