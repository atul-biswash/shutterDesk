"use server";

import { prisma } from "@/lib/db";
import { failure, type Result } from "@/lib/action-result";
import { PIN_PATTERN } from "@/lib/gallery";
import { clearFailures, isRateLimited, recordFailure } from "@/lib/rate-limit";
import {
  clientIp,
  findLiveGallery,
  getEventInvoiceLock,
  grantGalleryAccess,
  hasGalleryAccess,
  pinsMatch,
  type LiveGallery,
} from "@/lib/gallery-server";
import { createPresignedDownloadUrl, isR2Configured } from "@/lib/storage/r2";

const UNAVAILABLE = "This gallery is no longer available.";
const LOCKED = "Enter the gallery PIN to continue.";
const ZIP_URL_TTL_SECONDS = 4 * 60 * 60;

type Access =
  | { ok: true; gallery: LiveGallery }
  | { ok: false; error: string };

async function openGallery(slug: unknown): Promise<Access> {
  const gallery = await findLiveGallery(slug);
  if (!gallery) return failure(UNAVAILABLE);
  if (!(await hasGalleryAccess(gallery))) return failure(LOCKED);
  return { ok: true, gallery };
}

async function downloadBlocker(gallery: LiveGallery): Promise<string | null> {
  if (!gallery.allowDownload) return "Downloads are turned off for this gallery.";
  if (!isR2Configured()) return "Downloads are temporarily unavailable.";
  if (gallery.requirePaidInvoice) {
    const lock = await getEventInvoiceLock(gallery.organizationId, gallery.eventId);
    if (!lock.invoicePaid) {
      return "Full-resolution downloads unlock once the invoice is paid.";
    }
  }
  return null;
}

async function guarded<T extends object>(
  fallback: string,
  fn: () => Promise<Result<T>>
): Promise<Result<T>> {
  try {
    return await fn();
  } catch (e) {
    console.error(fallback, e);
    return failure(fallback);
  }
}

export async function unlockGallery(input: {
  slug: string;
  pin: string;
}): Promise<Result> {
  return guarded("Could not check the PIN. Try again.", async () => {
    const gallery = await findLiveGallery(input?.slug);
    if (!gallery) return failure(UNAVAILABLE);
    if (!gallery.pinCode) return { ok: true };

    const limitKey = `gallery-pin:${gallery.id}:${await clientIp()}`;
    if (isRateLimited(limitKey)) {
      return failure("Too many incorrect attempts. Wait 15 minutes and try again.");
    }

    const pin = typeof input.pin === "string" ? input.pin.trim() : "";
    if (!PIN_PATTERN.test(pin) || !pinsMatch(gallery.pinCode, pin)) {
      recordFailure(limitKey);
      return failure("That PIN is not correct.");
    }

    clearFailures(limitKey);
    await grantGalleryAccess(gallery);
    return { ok: true };
  });
}

export async function toggleGalleryFavorite(input: {
  slug: string;
  photoId: string;
}): Promise<Result<{ isFavorite: boolean }>> {
  return guarded("Could not update your favorite. Try again.", async () => {
    const access = await openGallery(input?.slug);
    if (!access.ok) return access;
    const { gallery } = access;

    if (typeof input.photoId !== "string" || !input.photoId) {
      return failure("Photo not found.");
    }

    const photo = await prisma.galleryPhoto.findFirst({
      where: {
        id: input.photoId,
        galleryId: gallery.id,
        organizationId: gallery.organizationId,
      },
      select: { id: true, isClientFavorite: true },
    });
    if (!photo) return failure("Photo not found.");

    const updated = await prisma.galleryPhoto.update({
      where: { id: photo.id, organizationId: gallery.organizationId },
      data: { isClientFavorite: !photo.isClientFavorite },
      select: { isClientFavorite: true },
    });

    return { ok: true, isFavorite: updated.isClientFavorite };
  });
}

export async function getGalleryPhotoDownload(input: {
  slug: string;
  photoId: string;
}): Promise<Result<{ url: string; filename: string }>> {
  return guarded("Could not prepare the download. Try again.", async () => {
    const access = await openGallery(input?.slug);
    if (!access.ok) return access;
    const { gallery } = access;

    const blocked = await downloadBlocker(gallery);
    if (blocked) return failure(blocked);

    if (typeof input.photoId !== "string" || !input.photoId) {
      return failure("Photo not found.");
    }
    const photo = await prisma.galleryPhoto.findFirst({
      where: {
        id: input.photoId,
        galleryId: gallery.id,
        organizationId: gallery.organizationId,
      },
      select: { originalKey: true, filename: true },
    });
    if (!photo) return failure("Photo not found.");

    const url = await createPresignedDownloadUrl({
      key: photo.originalKey,
      filename: photo.filename,
    });
    await prisma.gallery.update({
      where: { id: gallery.id, organizationId: gallery.organizationId },
      data: { downloadCount: { increment: 1 } },
    });

    return { ok: true, url, filename: photo.filename };
  });
}

const uniqueNames = (names: string[]) => {
  const used = new Map<string, number>();
  return names.map((name) => {
    const key = name.toLowerCase();
    const count = used.get(key) ?? 0;
    used.set(key, count + 1);
    if (count === 0) return name;
    const dot = name.lastIndexOf(".");
    return dot > 0
      ? `${name.slice(0, dot)} (${count + 1})${name.slice(dot)}`
      : `${name} (${count + 1})`;
  });
};

export async function getGalleryZipDownloads(input: {
  slug: string;
}): Promise<Result<{ files: { url: string; filename: string }[]; zipName: string }>> {
  return guarded("Could not prepare the download. Try again.", async () => {
    const access = await openGallery(input?.slug);
    if (!access.ok) return access;
    const { gallery } = access;

    const blocked = await downloadBlocker(gallery);
    if (blocked) return failure(blocked);

    const photos = await prisma.galleryPhoto.findMany({
      where: { galleryId: gallery.id, organizationId: gallery.organizationId },
      select: { originalKey: true, filename: true },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    });
    if (photos.length === 0) return failure("There are no photos to download yet.");

    const names = uniqueNames(photos.map((p) => p.filename));
    const files = await Promise.all(
      photos.map(async (photo, index) => ({
        filename: names[index],
        url: await createPresignedDownloadUrl({
          key: photo.originalKey,
          filename: names[index],
          expiresIn: ZIP_URL_TTL_SECONDS,
        }),
      }))
    );

    await prisma.gallery.update({
      where: { id: gallery.id, organizationId: gallery.organizationId },
      data: { downloadCount: { increment: 1 } },
    });

    const zipName = `${gallery.title.replace(/[^\w\- ]+/g, "").trim() || "gallery"}.zip`;
    return { ok: true, files, zipName };
  });
}
