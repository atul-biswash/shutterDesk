"use server";

import { randomBytes, randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { GalleryStatus, Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { failure, run, type Result } from "@/lib/action-result";
import {
  ACCEPTED_PHOTO_TYPES,
  MAX_FILENAME_LENGTH,
  MAX_GALLERY_EXPIRY_DAYS,
  MAX_GALLERY_TITLE_LENGTH,
  MAX_PHOTO_BYTES,
  MAX_PREVIEW_BYTES,
  MAX_UPLOAD_BATCH,
  PIN_PATTERN,
  PREVIEW_CONTENT_TYPE,
  UPLOAD_ID_PATTERN,
  formatFileSize,
  formatGB,
  galleryPath,
} from "@/lib/gallery";
import {
  originalKeyFor,
  previewKeyFor,
  removeGalleryPhotos,
  requireGalleryManager,
  reserveStorage,
  type GalleryManagerContext,
} from "@/lib/gallery-server";
import {
  createPresignedUploadUrl,
  deleteR2Objects,
  getObjectSize,
  isR2Configured,
} from "@/lib/storage/r2";

const EVENT_NOT_FOUND = "Event not found.";
const GALLERY_NOT_FOUND = "Create the gallery for this event first.";
const STORAGE_UNAVAILABLE =
  "Photo storage is not configured yet. Ask your platform administrator to add the R2 settings.";
const DAY_MS = 24 * 60 * 60 * 1000;
const HEAD_CONCURRENCY = 8;

class StorageLimitError extends Error {}

const slugify = (value: string) =>
  value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40) || "gallery";

const randomToken = () =>
  randomBytes(9).toString("base64url").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 10);

const cleanFilename = (value: unknown): string => {
  if (typeof value !== "string") return "";
  const base = value.split(/[\\/]/).pop() ?? "";
  return base.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, MAX_FILENAME_LENGTH);
};

const isPositiveInt = (value: unknown, max: number): value is number =>
  typeof value === "number" && Number.isInteger(value) && value > 0 && value <= max;

function revalidateGallery(eventId: string, slug?: string) {
  revalidatePath(`/admin/events/${eventId}/gallery`);
  revalidatePath(`/photographer/events/${eventId}/gallery`);
  revalidatePath("/billing");
  if (slug) revalidatePath(galleryPath(slug));
}

async function managedGallery(
  eventId: unknown,
  options: { staffOnly?: boolean } = {}
): Promise<
  | { ok: true; context: GalleryManagerContext & { gallery: NonNullable<GalleryManagerContext["gallery"]> } }
  | { ok: false; error: string }
> {
  const context = await requireGalleryManager(eventId, options);
  if (!context) return failure(EVENT_NOT_FOUND);
  if (!context.gallery) return failure(GALLERY_NOT_FOUND);
  return { ok: true, context: { ...context, gallery: context.gallery } };
}

export async function createGallery(
  eventId: string
): Promise<Result<{ slug: string }>> {
  return run("Failed to create the gallery.", async () => {
    const context = await requireGalleryManager(eventId);
    if (!context) return failure(EVENT_NOT_FOUND);
    if (context.gallery) return { ok: true, slug: context.gallery.slug };

    const { organizationId } = context.tenant;
    const organization = await prisma.organization.findUnique({
      where: { id: organizationId },
      select: { defaultGalleryExpiryDays: true },
    });
    const expiryDays = organization?.defaultGalleryExpiryDays ?? 45;

    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        const gallery = await prisma.gallery.create({
          data: {
            organizationId,
            eventId: context.event.id,
            title: context.event.title.slice(0, MAX_GALLERY_TITLE_LENGTH),
            slug: `${slugify(context.event.title)}-${randomToken()}`,
            expiresAt: new Date(Date.now() + expiryDays * DAY_MS),
          },
          select: { slug: true },
        });
        revalidateGallery(context.event.id);
        return { ok: true, slug: gallery.slug };
      } catch (e) {
        if (
          e instanceof Prisma.PrismaClientKnownRequestError &&
          e.code === "P2002"
        ) {
          const existing = await prisma.gallery.findFirst({
            where: { eventId: context.event.id, organizationId },
            select: { slug: true },
          });
          if (existing) return { ok: true, slug: existing.slug };
          continue;
        }
        throw e;
      }
    }
    return failure("Could not create a unique gallery link. Try again.");
  });
}

export type GallerySettingsInput = {
  eventId: string;
  title: string;
  publish: boolean;
  pinCode: string;
  expiresAt: string;
  allowDownload: boolean;
  requirePaidInvoice: boolean;
};

export async function updateGallerySettings(
  input: GallerySettingsInput
): Promise<Result> {
  return run("Failed to save gallery settings.", async () => {
    const managed = await managedGallery(input?.eventId, { staffOnly: true });
    if (!managed.ok) return managed;
    const { gallery, tenant, event } = managed.context;

    if (gallery.status === GalleryStatus.EXPIRED) {
      return failure("This gallery has expired and its photos were removed.");
    }

    const title = typeof input.title === "string" ? input.title.trim() : "";
    const pinCode = typeof input.pinCode === "string" ? input.pinCode.trim() : "";
    const expiresAt = new Date(typeof input.expiresAt === "string" ? input.expiresAt : "");

    if (!title) return failure("Gallery title is required.");
    if (title.length > MAX_GALLERY_TITLE_LENGTH) {
      return failure("Gallery title is too long.");
    }
    if (pinCode && !PIN_PATTERN.test(pinCode)) {
      return failure("PIN must be 4 to 6 digits.");
    }
    if (Number.isNaN(expiresAt.getTime())) {
      return failure("Choose a valid expiry date.");
    }
    if (expiresAt.getTime() > Date.now() + MAX_GALLERY_EXPIRY_DAYS * DAY_MS) {
      return failure(`Expiry can be at most ${MAX_GALLERY_EXPIRY_DAYS} days from today.`);
    }
    if (input.publish && expiresAt.getTime() <= Date.now()) {
      return failure("Choose an expiry date in the future before publishing.");
    }

    await prisma.gallery.update({
      where: { id: gallery.id, organizationId: tenant.organizationId },
      data: {
        title,
        pinCode: pinCode || null,
        expiresAt,
        status: input.publish ? GalleryStatus.PUBLISHED : GalleryStatus.DRAFT,
        allowDownload: input.allowDownload === true,
        requirePaidInvoice: input.requirePaidInvoice === true,
      },
    });

    revalidateGallery(event.id, gallery.slug);
    return { ok: true };
  });
}

export type UploadRequestFile = {
  filename: string;
  contentType: string;
  sizeBytes: number;
  previewSizeBytes: number;
};

export type UploadTicket = {
  id: string;
  originalUrl: string;
  previewUrl: string;
};

const ensureUploadable = (status: GalleryStatus, expiresAt: Date) => {
  if (status === GalleryStatus.EXPIRED) {
    return "This gallery has expired. Create a new event gallery to deliver more photos.";
  }
  if (expiresAt.getTime() <= Date.now()) {
    return "This gallery is past its expiry date. Extend it in Settings before uploading.";
  }
  return null;
};

export async function requestGalleryUploads(input: {
  eventId: string;
  files: UploadRequestFile[];
}): Promise<Result<{ uploads: UploadTicket[] }>> {
  return run("Failed to prepare the upload.", async () => {
    const managed = await managedGallery(input?.eventId);
    if (!managed.ok) return managed;
    const { gallery, tenant } = managed.context;
    if (!isR2Configured()) return failure(STORAGE_UNAVAILABLE);

    const blocked = ensureUploadable(gallery.status, gallery.expiresAt);
    if (blocked) return failure(blocked);

    const files = Array.isArray(input.files) ? input.files : [];
    if (files.length === 0) return failure("Choose at least one photo.");
    if (files.length > MAX_UPLOAD_BATCH) {
      return failure(`Upload at most ${MAX_UPLOAD_BATCH} photos at a time.`);
    }

    let batchBytes = 0;
    for (const file of files) {
      const name = cleanFilename(file?.filename);
      if (!name) return failure("Every photo needs a file name.");
      if (!ACCEPTED_PHOTO_TYPES.includes(file.contentType as (typeof ACCEPTED_PHOTO_TYPES)[number])) {
        return failure(`${name} is not a JPEG photo.`);
      }
      if (!isPositiveInt(file.sizeBytes, MAX_PHOTO_BYTES)) {
        return failure(`${name} is larger than ${formatFileSize(MAX_PHOTO_BYTES)}.`);
      }
      if (!isPositiveInt(file.previewSizeBytes, MAX_PREVIEW_BYTES)) {
        return failure(`The preview for ${name} could not be created.`);
      }
      batchBytes += file.sizeBytes + file.previewSizeBytes;
    }

    const organization = await prisma.organization.findUnique({
      where: { id: tenant.organizationId },
      select: { storageUsedBytes: true, storageLimitBytes: true },
    });
    if (!organization) return failure(EVENT_NOT_FOUND);
    const used = Number(organization.storageUsedBytes);
    const limit = Number(organization.storageLimitBytes);
    if (used + batchBytes > limit) {
      return failure(
        `Not enough storage: this batch needs ${formatGB(batchBytes)} but only ${formatGB(Math.max(0, limit - used))} is left.`
      );
    }

    const uploads = await Promise.all(
      files.map(async (file) => {
        const id = randomUUID();
        const [originalUrl, previewUrl] = await Promise.all([
          createPresignedUploadUrl({
            key: originalKeyFor(tenant.organizationId, gallery.id, id),
            contentType: file.contentType,
            contentLength: file.sizeBytes,
          }),
          createPresignedUploadUrl({
            key: previewKeyFor(tenant.organizationId, gallery.id, id),
            contentType: PREVIEW_CONTENT_TYPE,
            contentLength: file.previewSizeBytes,
          }),
        ]);
        return { id, originalUrl, previewUrl };
      })
    );

    return { ok: true, uploads };
  });
}

export type CommitUploadInput = {
  id: string;
  filename: string;
  width: number;
  height: number;
};

async function mapLimited<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>) {
  const results: R[] = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await fn(items[index]);
    }
  });
  await Promise.all(workers);
  return results;
}

export async function commitGalleryUploads(input: {
  eventId: string;
  uploads: CommitUploadInput[];
}): Promise<Result<{ committed: number; storageUsedBytes: number }>> {
  return run("Failed to save the uploaded photos.", async () => {
    const managed = await managedGallery(input?.eventId);
    if (!managed.ok) return managed;
    const { gallery, tenant, event } = managed.context;
    const { organizationId } = tenant;

    const uploads = Array.isArray(input.uploads) ? input.uploads : [];
    if (uploads.length === 0) return failure("Nothing to save.");
    if (uploads.length > MAX_UPLOAD_BATCH) return failure("Too many photos in one batch.");

    const seen = new Set<string>();
    for (const upload of uploads) {
      if (typeof upload?.id !== "string" || !UPLOAD_ID_PATTERN.test(upload.id) || seen.has(upload.id)) {
        return failure("The upload list is invalid.");
      }
      seen.add(upload.id);
      if (!cleanFilename(upload.filename)) return failure("Every photo needs a file name.");
      if (!isPositiveInt(upload.width, 100_000) || !isPositiveInt(upload.height, 100_000)) {
        return failure(`Could not read the dimensions of ${cleanFilename(upload.filename)}.`);
      }
    }

    const keyed = uploads.map((upload) => ({
      ...upload,
      filename: cleanFilename(upload.filename),
      originalKey: originalKeyFor(organizationId, gallery.id, upload.id),
      previewKey: previewKeyFor(organizationId, gallery.id, upload.id),
    }));

    const already = await prisma.galleryPhoto.findMany({
      where: {
        organizationId,
        galleryId: gallery.id,
        originalKey: { in: keyed.map((k) => k.originalKey) },
      },
      select: { originalKey: true },
    });
    const committedKeys = new Set(already.map((p) => p.originalKey));
    const pending = keyed.filter((k) => !committedKeys.has(k.originalKey));
    if (pending.length === 0) {
      const organization = await prisma.organization.findUnique({
        where: { id: organizationId },
        select: { storageUsedBytes: true },
      });
      return {
        ok: true,
        committed: 0,
        storageUsedBytes: Number(organization?.storageUsedBytes ?? 0),
      };
    }

    const sized = await mapLimited(pending, HEAD_CONCURRENCY, async (upload) => {
      const [original, preview] = await Promise.all([
        getObjectSize(upload.originalKey),
        getObjectSize(upload.previewKey),
      ]);
      return { upload, original, preview };
    });

    const missing = sized.filter((s) => s.original === null || s.preview === null);
    if (missing.length > 0) {
      await deleteR2Objects(
        missing.flatMap((m) => [m.upload.originalKey, m.upload.previewKey])
      ).catch((e) => console.error("Failed to clean up partial uploads", e));
      return failure(
        `${missing.length} photo${missing.length === 1 ? "" : "s"} did not finish uploading. Try them again.`
      );
    }

    const blocked = ensureUploadable(gallery.status, gallery.expiresAt);
    const oversized = sized.some(
      (s) => (s.original ?? 0) > MAX_PHOTO_BYTES || (s.preview ?? 0) > MAX_PREVIEW_BYTES
    );
    if (blocked || oversized) {
      await deleteR2Objects(
        sized.flatMap((s) => [s.upload.originalKey, s.upload.previewKey])
      ).catch((e) => console.error("Failed to clean up rejected uploads", e));
      return failure(blocked ?? "A photo was larger than allowed and was removed.");
    }

    const rows = sized.map((s) => ({
      ...s.upload,
      sizeBytes: BigInt((s.original ?? 0) + (s.preview ?? 0)),
    }));
    const totalBytes = rows.reduce((sum, row) => sum + row.sizeBytes, BigInt(0));

    try {
      const storageUsedBytes = await prisma.$transaction(async (tx) => {
        const reserved = await reserveStorage(tx, organizationId, totalBytes);
        if (!reserved) throw new StorageLimitError("Storage limit reached");

        const last = await tx.galleryPhoto.aggregate({
          where: { organizationId, galleryId: gallery.id },
          _max: { sortOrder: true },
        });
        const start = (last._max.sortOrder ?? -1) + 1;

        await tx.galleryPhoto.createMany({
          data: rows.map((row, index) => ({
            organizationId,
            galleryId: gallery.id,
            originalKey: row.originalKey,
            previewKey: row.previewKey,
            filename: row.filename,
            sizeBytes: row.sizeBytes,
            width: row.width,
            height: row.height,
            sortOrder: start + index,
            uploadedById: tenant.userId,
          })),
        });

        const organization = await tx.organization.findUniqueOrThrow({
          where: { id: organizationId },
          select: { storageUsedBytes: true },
        });
        return Number(organization.storageUsedBytes);
      });

      revalidateGallery(event.id, gallery.slug);
      return { ok: true, committed: rows.length, storageUsedBytes };
    } catch (e) {
      if (e instanceof StorageLimitError) {
        await deleteR2Objects(
          rows.flatMap((row) => [row.originalKey, row.previewKey])
        ).catch((err) => console.error("Failed to clean up over-quota uploads", err));
        return failure("Your studio's storage is full. Delete old photos or ask to raise the limit.");
      }
      throw e;
    }
  });
}

export async function deleteGalleryPhoto(input: {
  eventId: string;
  photoId: string;
}): Promise<Result<{ storageUsedBytes: number }>> {
  return run("Failed to delete the photo.", async () => {
    const managed = await managedGallery(input?.eventId);
    if (!managed.ok) return managed;
    const { gallery, tenant, isStaff, event } = managed.context;
    if (!isR2Configured()) return failure(STORAGE_UNAVAILABLE);

    if (typeof input.photoId !== "string" || !input.photoId) {
      return failure("Photo not found.");
    }

    const photo = await prisma.galleryPhoto.findFirst({
      where: {
        id: input.photoId,
        organizationId: tenant.organizationId,
        galleryId: gallery.id,
      },
      select: { id: true, originalKey: true, previewKey: true, uploadedById: true },
    });
    if (!photo) return failure("Photo not found.");
    if (!isStaff && photo.uploadedById !== tenant.userId) {
      return failure("You can only delete photos you uploaded.");
    }

    await removeGalleryPhotos(tenant.organizationId, gallery.id, [photo]);
    const organization = await prisma.organization.findUnique({
      where: { id: tenant.organizationId },
      select: { storageUsedBytes: true },
    });

    revalidateGallery(event.id, gallery.slug);
    return { ok: true, storageUsedBytes: Number(organization?.storageUsedBytes ?? 0) };
  });
}

export async function setGalleryCover(input: {
  eventId: string;
  photoId: string;
}): Promise<Result> {
  return run("Failed to set the cover photo.", async () => {
    const managed = await managedGallery(input?.eventId, { staffOnly: true });
    if (!managed.ok) return managed;
    const { gallery, tenant, event } = managed.context;

    if (typeof input.photoId !== "string" || !input.photoId) {
      return failure("Photo not found.");
    }
    const photo = await prisma.galleryPhoto.findFirst({
      where: {
        id: input.photoId,
        organizationId: tenant.organizationId,
        galleryId: gallery.id,
      },
      select: { id: true },
    });
    if (!photo) return failure("Photo not found.");

    await prisma.gallery.update({
      where: { id: gallery.id, organizationId: tenant.organizationId },
      data: { coverPhotoId: photo.id },
    });

    revalidateGallery(event.id, gallery.slug);
    return { ok: true };
  });
}
