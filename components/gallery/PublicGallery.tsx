"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  FileArchive,
  Heart,
  ImageIcon,
  Loader2,
  Lock,
  X,
} from "lucide-react";
import { downloadZip } from "client-zip";
import { Button } from "@/components/ui/button";
import { CalotypeMark } from "@/components/brand/Logo";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { StudioLetterhead, type StudioBranding } from "@/components/invoice/StudioLetterhead";
import { BRAND_NAME } from "@/lib/brand";
import {
  getGalleryPhotoDownload,
  getGalleryZipDownloads,
  toggleGalleryFavorite,
} from "@/lib/gallery-public-actions";
import { formatDate, formatDateLong } from "@/lib/constants";
import { formatBDTWithDecimals } from "@/lib/currency";
import { cn } from "@/lib/utils";

type PublicPhoto = {
  id: string;
  filename: string;
  width: number;
  height: number;
  isClientFavorite: boolean;
  previewUrl: string | null;
};

type Filter = "all" | "favorites";

type SaveFilePicker = (options: {
  suggestedName: string;
  types: { description: string; accept: Record<string, string[]> }[];
}) => Promise<{ createWritable: () => Promise<WritableStream<Uint8Array>> }>;

const triggerDownload = (url: string, filename: string) => {
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  link.remove();
};

const isAbort = (e: unknown) => e instanceof DOMException && e.name === "AbortError";

export function PublicGallery({
  slug,
  title,
  expiresAt,
  event,
  studio,
  photos: initialPhotos,
  coverUrl,
  allowDownload,
  downloadsLocked,
  invoice,
}: {
  slug: string;
  title: string;
  expiresAt: Date;
  event: { title: string; date: Date; clientName: string };
  studio: StudioBranding;
  photos: PublicPhoto[];
  coverUrl: string | null;
  allowDownload: boolean;
  downloadsLocked: boolean;
  invoice: { hasInvoice: boolean; invoicePaid: boolean; balanceDue: number };
}) {
  const [photos, setPhotos] = useState(initialPhotos);
  const [filter, setFilter] = useState<Filter>("all");
  const [openId, setOpenId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [zipProgress, setZipProgress] = useState<{ done: number; total: number } | null>(null);

  const favorites = useMemo(() => photos.filter((p) => p.isClientFavorite), [photos]);
  const shown = filter === "favorites" ? favorites : photos;
  const openIndex = openId ? shown.findIndex((p) => p.id === openId) : -1;
  const current = openIndex >= 0 ? shown[openIndex] : null;
  const canDownload = allowDownload && !downloadsLocked;

  const step = useCallback(
    (delta: number) => {
      if (openIndex < 0 || shown.length === 0) return;
      const next = (openIndex + delta + shown.length) % shown.length;
      setOpenId(shown[next].id);
    },
    [openIndex, shown]
  );

  useEffect(() => {
    if (!current) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") step(1);
      else if (e.key === "ArrowLeft") step(-1);
      else if (e.key === "Escape") setOpenId(null);
    };
    window.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [current, step]);

  useEffect(() => {
    if (openId && openIndex < 0) setOpenId(null);
  }, [openId, openIndex]);

  const toggleFavorite = async (photo: PublicPhoto) => {
    const next = !photo.isClientFavorite;
    setPhotos((list) => list.map((p) => (p.id === photo.id ? { ...p, isClientFavorite: next } : p)));
    const result = await toggleGalleryFavorite({ slug, photoId: photo.id });
    if (!result.ok) {
      setPhotos((list) =>
        list.map((p) => (p.id === photo.id ? { ...p, isClientFavorite: photo.isClientFavorite } : p))
      );
      setNotice(result.error);
      return;
    }
    setPhotos((list) =>
      list.map((p) => (p.id === photo.id ? { ...p, isClientFavorite: result.isFavorite } : p))
    );
  };

  const downloadOne = async (photo: PublicPhoto) => {
    setNotice(null);
    setDownloadingId(photo.id);
    try {
      const result = await getGalleryPhotoDownload({ slug, photoId: photo.id });
      if (!result.ok) {
        setNotice(result.error);
        return;
      }
      triggerDownload(result.url, result.filename);
    } finally {
      setDownloadingId(null);
    }
  };

  const downloadAll = async () => {
    setNotice(null);
    const result = await getGalleryZipDownloads({ slug });
    if (!result.ok) {
      setNotice(result.error);
      return;
    }
    const { files, zipName } = result;
    setZipProgress({ done: 0, total: files.length });

    async function* entries() {
      for (const [index, file] of files.entries()) {
        const response = await fetch(file.url);
        if (!response.ok) throw new Error(`Could not fetch ${file.filename}.`);
        yield { name: file.filename, input: response };
        setZipProgress({ done: index + 1, total: files.length });
      }
    }

    try {
      const picker = (window as unknown as { showSaveFilePicker?: SaveFilePicker })
        .showSaveFilePicker;
      if (picker) {
        const handle = await picker({
          suggestedName: zipName,
          types: [{ description: "ZIP archive", accept: { "application/zip": [".zip"] } }],
        });
        const writable = await handle.createWritable();
        const body = downloadZip(entries()).body;
        if (!body) throw new Error("Your browser could not build the ZIP.");
        await body.pipeTo(writable);
      } else {
        const blob = await downloadZip(entries()).blob();
        const url = URL.createObjectURL(blob);
        triggerDownload(url, zipName);
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
      }
    } catch (e) {
      if (!isAbort(e)) {
        setNotice(
          e instanceof Error ? `The ZIP download stopped: ${e.message}` : "The ZIP download stopped."
        );
      }
    } finally {
      setZipProgress(null);
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <header className="relative overflow-hidden border-b border-border">
        {coverUrl && (
          <div className="absolute inset-0">
            <img src={coverUrl} alt="" className="w-full h-full object-cover opacity-30" />
            <div className="absolute inset-0 bg-gradient-to-b from-background/60 via-background/80 to-background" />
          </div>
        )}
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 pt-10 pb-12 space-y-10">
          <div className="flex items-start justify-between gap-4">
            <StudioLetterhead studio={studio} tone="app" />
            <ThemeToggle className="shrink-0" />
          </div>
          <div className="opacity-0 animate-fade-in">
            <p className="text-[10px] font-sans uppercase tracking-widest text-text-muted">
              {formatDateLong(event.date)} · Prepared for {event.clientName}
            </p>
            <h1 className="font-serif text-4xl sm:text-5xl text-text-primary mt-2 leading-tight">
              {title}
            </h1>
            <p className="text-sm font-sans text-text-secondary mt-2">
              {photos.length} photo{photos.length === 1 ? "" : "s"} · Available until{" "}
              {formatDate(expiresAt)}
            </p>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        {allowDownload && downloadsLocked && (
          <div className="flex items-start gap-3 px-4 py-3 rounded-lg bg-brand-subtle border border-brand/30 opacity-0 animate-fade-in-delay-1">
            <Lock className="w-4 h-4 text-brand mt-0.5 shrink-0" strokeWidth={1.75} />
            <div className="text-sm font-sans text-text-secondary">
              <p className="text-text-primary font-medium">Downloads will open soon</p>
              <p className="mt-0.5">
                {invoice.hasInvoice && invoice.balanceDue > 0
                  ? `Full-resolution downloads unlock once the remaining balance of ${formatBDTWithDecimals(invoice.balanceDue)} is settled.`
                  : "Full-resolution downloads unlock once your invoice is settled."}{" "}
                You can browse and favorite your photos in the meantime.
                {studio.email || studio.phone
                  ? ` Questions? Reach ${studio.name} at ${[studio.email, studio.phone].filter(Boolean).join(" or ")}.`
                  : ""}
              </p>
            </div>
          </div>
        )}

        {notice && (
          <div className="flex items-start gap-2 px-3 py-2 rounded-md bg-red-expense-subtle border border-red-expense/30 text-xs font-sans text-red-expense">
            <span className="flex-1">{notice}</span>
            <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss">
              <X className="w-3.5 h-3.5" strokeWidth={2} />
            </button>
          </div>
        )}

        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-1 p-1 rounded-md bg-surface border border-border">
            {(
              [
                { id: "all", label: `All (${photos.length})` },
                { id: "favorites", label: `Favorites (${favorites.length})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={cn(
                  "px-3 py-1.5 rounded-sm text-xs font-sans transition-colors",
                  filter === tab.id
                    ? "bg-brand-subtle text-brand"
                    : "text-text-secondary hover:text-text-primary"
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>
          {canDownload && photos.length > 0 && (
            <Button onClick={downloadAll} disabled={!!zipProgress} size="sm">
              {zipProgress ? (
                <Loader2 className="w-4 h-4 animate-spin" strokeWidth={2} />
              ) : (
                <FileArchive className="w-4 h-4" strokeWidth={2} />
              )}
              {zipProgress
                ? `Zipping ${zipProgress.done} / ${zipProgress.total}`
                : "Download All (ZIP)"}
            </Button>
          )}
        </div>

        {shown.length === 0 ? (
          <div className="py-20 text-center">
            <ImageIcon className="w-6 h-6 text-text-muted mx-auto" strokeWidth={1.5} />
            <p className="text-sm font-sans text-text-secondary mt-2">
              {filter === "favorites"
                ? "Tap the heart on any photo to save it to your favorites."
                : "Your photos are on their way. Check back soon."}
            </p>
          </div>
        ) : (
          <div className="columns-1 sm:columns-2 lg:columns-3 xl:columns-4 gap-3">
            {shown.map((photo) => (
              <div
                key={photo.id}
                className="group relative mb-3 break-inside-avoid rounded-md overflow-hidden bg-surface-raised border border-border-subtle"
              >
                <button
                  type="button"
                  onClick={() => setOpenId(photo.id)}
                  className="block w-full focus:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                  aria-label={`Open ${photo.filename}`}
                >
                  {photo.previewUrl ? (
                    <img
                      src={photo.previewUrl}
                      alt={photo.filename}
                      width={photo.width}
                      height={photo.height}
                      loading="lazy"
                      className="w-full h-auto"
                    />
                  ) : (
                    <div className="aspect-[4/3] flex items-center justify-center">
                      <ImageIcon className="w-5 h-5 text-text-muted" strokeWidth={1.5} />
                    </div>
                  )}
                </button>
                <div className="dark absolute top-2 right-2 flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => toggleFavorite(photo)}
                    className={cn(
                      "w-8 h-8 rounded-full bg-black/60 backdrop-blur-sm flex items-center justify-center transition-opacity",
                      photo.isClientFavorite ? "opacity-100" : "opacity-0 group-hover:opacity-100 focus:opacity-100"
                    )}
                    aria-pressed={photo.isClientFavorite}
                    aria-label={photo.isClientFavorite ? "Remove from favorites" : "Add to favorites"}
                  >
                    <Heart
                      className={cn(
                        "w-4 h-4",
                        photo.isClientFavorite ? "text-brand fill-brand" : "text-text-primary"
                      )}
                      strokeWidth={2}
                    />
                  </button>
                  {canDownload && (
                    <button
                      type="button"
                      onClick={() => downloadOne(photo)}
                      disabled={downloadingId === photo.id}
                      className="w-8 h-8 rounded-full bg-black/60 backdrop-blur-sm flex items-center justify-center opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity"
                      aria-label={`Download ${photo.filename}`}
                    >
                      {downloadingId === photo.id ? (
                        <Loader2 className="w-4 h-4 text-text-primary animate-spin" strokeWidth={2} />
                      ) : (
                        <Download className="w-4 h-4 text-text-primary" strokeWidth={2} />
                      )}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </main>

      <footer className="border-t border-border-subtle">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 flex items-center justify-between gap-3 flex-wrap text-[11px] font-sans text-text-muted">
          <span>
            © {studio.name}
            {studio.email ? ` · ${studio.email}` : ""}
            {studio.phone ? ` · ${studio.phone}` : ""}
          </span>
          <span className="inline-flex items-center gap-1.5">
            Delivered with
            <CalotypeMark className="w-3.5 h-3.5" />
            <span className="font-serif text-xs text-text-secondary">{BRAND_NAME}</span>
          </span>
        </div>
      </footer>

      {current && (
        <div
          className="dark fixed inset-0 z-50 bg-black/95 flex flex-col"
          role="dialog"
          aria-modal="true"
          aria-label={current.filename}
        >
          <div className="flex items-center justify-between gap-3 px-4 py-3">
            <p className="text-xs font-sans text-text-secondary truncate">
              {current.filename}
              <span className="text-text-muted">
                {" "}
                · {openIndex + 1} of {shown.length}
              </span>
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => toggleFavorite(current)}
                className="w-9 h-9 rounded-full hover:bg-surface-hover flex items-center justify-center"
                aria-pressed={current.isClientFavorite}
                aria-label={current.isClientFavorite ? "Remove from favorites" : "Add to favorites"}
              >
                <Heart
                  className={cn(
                    "w-5 h-5",
                    current.isClientFavorite ? "text-brand fill-brand" : "text-text-primary"
                  )}
                  strokeWidth={1.75}
                />
              </button>
              {canDownload && (
                <button
                  type="button"
                  onClick={() => downloadOne(current)}
                  disabled={downloadingId === current.id}
                  className="w-9 h-9 rounded-full hover:bg-surface-hover flex items-center justify-center"
                  aria-label={`Download ${current.filename}`}
                >
                  {downloadingId === current.id ? (
                    <Loader2 className="w-5 h-5 text-text-primary animate-spin" strokeWidth={1.75} />
                  ) : (
                    <Download className="w-5 h-5 text-text-primary" strokeWidth={1.75} />
                  )}
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpenId(null)}
                className="w-9 h-9 rounded-full hover:bg-surface-hover flex items-center justify-center"
                aria-label="Close"
              >
                <X className="w-5 h-5 text-text-primary" strokeWidth={1.75} />
              </button>
            </div>
          </div>
          <div className="relative flex-1 min-h-0 flex items-center justify-center px-4 pb-6">
            {current.previewUrl ? (
              <img
                key={current.id}
                src={current.previewUrl}
                alt={current.filename}
                className="max-w-full max-h-full object-contain animate-fade-in"
              />
            ) : (
              <ImageIcon className="w-8 h-8 text-text-muted" strokeWidth={1.5} />
            )}
            {shown.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={() => step(-1)}
                  className="absolute left-2 sm:left-4 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-black/60 hover:bg-surface-hover flex items-center justify-center"
                  aria-label="Previous photo"
                >
                  <ChevronLeft className="w-6 h-6 text-text-primary" strokeWidth={1.75} />
                </button>
                <button
                  type="button"
                  onClick={() => step(1)}
                  className="absolute right-2 sm:right-4 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-black/60 hover:bg-surface-hover flex items-center justify-center"
                  aria-label="Next photo"
                >
                  <ChevronRight className="w-6 h-6 text-text-primary" strokeWidth={1.75} />
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
