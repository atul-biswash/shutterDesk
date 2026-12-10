import type { GalleryStatus } from "@prisma/client";

export const ACCEPTED_PHOTO_TYPES = ["image/jpeg"] as const;
export const PREVIEW_CONTENT_TYPE = "image/webp";
export const PREVIEW_MAX_WIDTH = 1600;
export const PREVIEW_QUALITY = 0.8;
export const UPLOAD_CONCURRENCY = 4;
export const MAX_PHOTO_BYTES = 80 * 1024 * 1024;
export const MAX_PREVIEW_BYTES = 15 * 1024 * 1024;
export const MAX_UPLOAD_BATCH = 100;
export const MAX_FILENAME_LENGTH = 200;
export const MAX_GALLERY_TITLE_LENGTH = 120;
export const MAX_GALLERY_EXPIRY_DAYS = 730;
export const PIN_PATTERN = /^\d{4,6}$/;
export const UPLOAD_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export const GALLERY_STATUS_LABEL: Record<GalleryStatus, string> = {
  DRAFT: "Draft",
  PUBLISHED: "Published",
  EXPIRED: "Expired",
};

const BYTES_PER_GB = 1024 ** 3;
const BYTES_PER_MB = 1024 ** 2;

export const formatGB = (bytes: number): string => {
  const gb = bytes / BYTES_PER_GB;
  return `${gb >= 100 ? gb.toFixed(0) : gb >= 10 ? gb.toFixed(1) : gb.toFixed(2)} GB`;
};

export const formatFileSize = (bytes: number): string =>
  bytes >= BYTES_PER_GB
    ? formatGB(bytes)
    : `${(bytes / BYTES_PER_MB).toFixed(bytes >= 10 * BYTES_PER_MB ? 0 : 1)} MB`;

export const storagePercent = (used: number, limit: number): number =>
  limit > 0 ? Math.min(100, Math.round((used / limit) * 1000) / 10) : 100;

export const isGalleryLive = (
  status: GalleryStatus,
  expiresAt: Date | string,
  now: Date = new Date()
): boolean => status === "PUBLISHED" && new Date(expiresAt).getTime() > now.getTime();

export const galleryPath = (slug: string) => `/gallery/${slug}`;

export const toDateInputValue = (date: Date | string): string => {
  const d = new Date(date);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
