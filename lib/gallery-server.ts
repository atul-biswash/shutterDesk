import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies, headers } from "next/headers";
import {
  GalleryStatus,
  InvoiceStatus,
  PaymentType,
  Prisma,
  type Role,
} from "@prisma/client";
import { prisma } from "@/lib/db";
import { UnauthorizedError, requireUser, type TenantContext } from "@/lib/tenant";
import { isStaffRole } from "@/lib/roles";
import { galleryPath, isGalleryLive } from "@/lib/gallery";
import { deleteR2Objects } from "@/lib/storage/r2";

const ACCESS_COOKIE_PREFIX = "sd_gallery_";
const ACCESS_TTL_SECONDS = 7 * 24 * 60 * 60;
const SLUG_PATTERN = /^[a-z0-9-]{6,80}$/;
const REMOVE_BATCH_SIZE = 500;

export const originalKeyFor = (
  organizationId: string,
  galleryId: string,
  uploadId: string
) => `orgs/${organizationId}/galleries/${galleryId}/orig/${uploadId}.jpg`;

export const previewKeyFor = (
  organizationId: string,
  galleryId: string,
  uploadId: string
) => `orgs/${organizationId}/galleries/${galleryId}/web/${uploadId}.webp`;

export type GalleryManagerContext = {
  tenant: TenantContext;
  isStaff: boolean;
  event: {
    id: string;
    title: string;
    date: Date;
    clientName: string;
    photographerId: string | null;
  };
  gallery: {
    id: string;
    slug: string;
    status: GalleryStatus;
    expiresAt: Date;
    coverPhotoId: string | null;
  } | null;
};

const canManageGalleries = (role: Role) =>
  isStaffRole(role) || role === "PHOTOGRAPHER";

export async function requireGalleryManager(
  eventId: unknown,
  options: { staffOnly?: boolean; allowReadOnly?: boolean } = {}
): Promise<GalleryManagerContext | null> {
  const tenant = await requireUser({ allowReadOnly: options.allowReadOnly ?? false });
  const isStaff = isStaffRole(tenant.role);
  if (!canManageGalleries(tenant.role) || (options.staffOnly && !isStaff)) {
    throw new UnauthorizedError("Unauthorized");
  }
  if (typeof eventId !== "string" || !eventId) return null;

  const event = await prisma.event.findFirst({
    where: {
      id: eventId,
      organizationId: tenant.organizationId,
      ...(isStaff ? {} : { photographerId: tenant.userId }),
    },
    select: {
      id: true,
      title: true,
      date: true,
      clientName: true,
      photographerId: true,
    },
  });
  if (!event) return null;

  const gallery = await prisma.gallery.findFirst({
    where: { eventId: event.id, organizationId: tenant.organizationId },
    select: {
      id: true,
      slug: true,
      status: true,
      expiresAt: true,
      coverPhotoId: true,
    },
  });

  return { tenant, isStaff, event, gallery };
}

export type InvoiceLock = {
  hasInvoice: boolean;
  invoicePaid: boolean;
  balanceDue: number;
};

export async function getEventInvoiceLock(
  organizationId: string,
  eventId: string
): Promise<InvoiceLock> {
  const invoices = await prisma.invoice.findMany({
    where: { organizationId, eventId },
    select: {
      status: true,
      grandTotal: true,
      payments: {
        where: { organizationId, type: PaymentType.INCOME_CLIENT },
        select: { amount: true },
      },
    },
  });

  const unpaid = invoices.filter((i) => i.status !== InvoiceStatus.PAID);
  const balance = unpaid.reduce((sum, invoice) => {
    const paid = invoice.payments.reduce((s, p) => s + Number(p.amount), 0);
    return sum + Math.max(0, Number(invoice.grandTotal) - paid);
  }, 0);

  return {
    hasInvoice: invoices.length > 0,
    invoicePaid: invoices.length > 0 && unpaid.length === 0,
    balanceDue: Math.round(balance * 100) / 100,
  };
}

const publicGallerySelect = {
  id: true,
  organizationId: true,
  eventId: true,
  title: true,
  slug: true,
  pinCode: true,
  status: true,
  expiresAt: true,
  allowDownload: true,
  requirePaidInvoice: true,
  coverPhotoId: true,
} satisfies Prisma.GallerySelect;

export type LiveGallery = Prisma.GalleryGetPayload<{
  select: typeof publicGallerySelect;
}>;

export async function findLiveGallery(slug: unknown): Promise<LiveGallery | null> {
  if (typeof slug !== "string" || !SLUG_PATTERN.test(slug)) return null;
  const gallery = await prisma.gallery.findUnique({
    where: { slug },
    select: publicGallerySelect,
  });
  if (!gallery || !isGalleryLive(gallery.status, gallery.expiresAt)) return null;
  return gallery;
}

export async function recordGalleryView(gallery: Pick<LiveGallery, "id" | "organizationId">) {
  await prisma.gallery.updateMany({
    where: { id: gallery.id, organizationId: gallery.organizationId },
    data: { viewCount: { increment: 1 } },
  });
}

const accessSecret = () => {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("AUTH_SECRET is not set.");
  return secret;
};

const accessCookieName = (galleryId: string) => `${ACCESS_COOKIE_PREFIX}${galleryId}`;

const accessSignature = (galleryId: string, pinCode: string, expires: number) =>
  createHmac("sha256", accessSecret())
    .update(`gallery-access:${galleryId}:${pinCode}:${expires}`)
    .digest("base64url");

export async function grantGalleryAccess(gallery: Pick<LiveGallery, "id" | "slug" | "pinCode">) {
  if (!gallery.pinCode) return;
  const expires = Math.floor(Date.now() / 1000) + ACCESS_TTL_SECONDS;
  const value = `${expires}.${accessSignature(gallery.id, gallery.pinCode, expires)}`;
  const store = await cookies();
  store.set(accessCookieName(gallery.id), value, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: galleryPath(gallery.slug),
    maxAge: ACCESS_TTL_SECONDS,
  });
}

export async function hasGalleryAccess(
  gallery: Pick<LiveGallery, "id" | "pinCode">
): Promise<boolean> {
  if (!gallery.pinCode) return true;
  const store = await cookies();
  const raw = store.get(accessCookieName(gallery.id))?.value;
  if (!raw) return false;
  const [expiresText, signature] = raw.split(".");
  const expires = Number(expiresText);
  if (!signature || !Number.isInteger(expires)) return false;
  if (expires * 1000 <= Date.now()) return false;
  const expected = Buffer.from(accessSignature(gallery.id, gallery.pinCode, expires));
  const given = Buffer.from(signature);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

export const pinsMatch = (expected: string, given: string) => {
  const a = Buffer.from(expected);
  const b = Buffer.from(given);
  return a.length === b.length && timingSafeEqual(a, b);
};

export async function clientIp() {
  const list = await headers();
  const forwarded = list.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || list.get("x-real-ip") || "unknown";
}

export async function adjustStorageUsage(
  db: Prisma.TransactionClient | typeof prisma,
  organizationId: string,
  deltaBytes: bigint
) {
  if (deltaBytes === BigInt(0)) return;
  await db.$executeRaw`
    UPDATE "Organization"
    SET "storageUsedBytes" = GREATEST("storageUsedBytes" + ${deltaBytes}, 0)
    WHERE "id" = ${organizationId}
  `;
}

export async function reserveStorage(
  db: Prisma.TransactionClient,
  organizationId: string,
  bytes: bigint
): Promise<boolean> {
  const updated = await db.$executeRaw`
    UPDATE "Organization"
    SET "storageUsedBytes" = "storageUsedBytes" + ${bytes}
    WHERE "id" = ${organizationId}
      AND "storageUsedBytes" + ${bytes} <= "storageLimitBytes"
  `;
  return updated === 1;
}

type RemovablePhoto = {
  id: string;
  originalKey: string;
  previewKey: string;
};

export async function removeGalleryPhotos(
  organizationId: string,
  galleryId: string,
  photos: RemovablePhoto[]
): Promise<{ removed: number; bytesFreed: number }> {
  let removed = 0;
  let bytesFreed = BigInt(0);

  for (let i = 0; i < photos.length; i += REMOVE_BATCH_SIZE) {
    const batch = photos.slice(i, i + REMOVE_BATCH_SIZE);
    await deleteR2Objects(batch.flatMap((p) => [p.originalKey, p.previewKey]));
    const ids = batch.map((p) => p.id);

    const freed = await prisma.$transaction(async (tx) => {
      const deleted = await tx.$queryRaw<{ sizeBytes: bigint }[]>`
        DELETE FROM "GalleryPhoto"
        WHERE "organizationId" = ${organizationId}
          AND "galleryId" = ${galleryId}
          AND "id" = ANY(${ids})
        RETURNING "sizeBytes"
      `;
      const bytes = deleted.reduce((sum, row) => sum + BigInt(row.sizeBytes), BigInt(0));
      await adjustStorageUsage(tx, organizationId, -bytes);
      await tx.gallery.updateMany({
        where: { id: galleryId, organizationId, coverPhotoId: { in: ids } },
        data: { coverPhotoId: null },
      });
      return { count: deleted.length, bytes };
    });

    removed += freed.count;
    bytesFreed += freed.bytes;
  }

  return { removed, bytesFreed: Number(bytesFreed) };
}

export type CleanupReport = {
  checked: number;
  expired: number;
  photosRemoved: number;
  bytesFreed: number;
  failures: { galleryId: string; error: string }[];
};

export async function expireDueGalleries(limit = 25): Promise<CleanupReport> {
  const due = await prisma.gallery.findMany({
    where: {
      expiresAt: { lte: new Date() },
      status: { not: GalleryStatus.EXPIRED },
    },
    select: { id: true, organizationId: true },
    orderBy: { expiresAt: "asc" },
    take: limit,
  });

  const report: CleanupReport = {
    checked: due.length,
    expired: 0,
    photosRemoved: 0,
    bytesFreed: 0,
    failures: [],
  };

  for (const gallery of due) {
    try {
      const photos = await prisma.galleryPhoto.findMany({
        where: { organizationId: gallery.organizationId, galleryId: gallery.id },
        select: { id: true, originalKey: true, previewKey: true },
      });
      const outcome = await removeGalleryPhotos(
        gallery.organizationId,
        gallery.id,
        photos
      );
      await prisma.gallery.updateMany({
        where: { id: gallery.id, organizationId: gallery.organizationId },
        data: { status: GalleryStatus.EXPIRED, coverPhotoId: null },
      });
      report.expired += 1;
      report.photosRemoved += outcome.removed;
      report.bytesFreed += outcome.bytesFreed;
    } catch (e) {
      console.error("Failed to expire gallery", gallery.id, e);
      report.failures.push({
        galleryId: gallery.id,
        error: e instanceof Error ? e.message : "Unknown error",
      });
    }
  }

  return report;
}
