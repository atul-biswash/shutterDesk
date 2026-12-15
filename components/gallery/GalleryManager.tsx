"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Check,
  ClipboardCopy,
  Download,
  Eye,
  ExternalLink,
  Heart,
  ImageIcon,
  Images,
  Loader2,
  Lock,
  Settings2,
  Star,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import type { GalleryManagerData, GalleryPhotoItem } from "@/lib/data";
import { createGallery, deleteGalleryPhoto, setGalleryCover } from "@/lib/gallery-actions";
import {
  GALLERY_STATUS_LABEL,
  formatFileSize,
  galleryPath,
  isGalleryLive,
} from "@/lib/gallery";
import { formatDate, formatDateLong } from "@/lib/constants";
import { formatBDTWithDecimals } from "@/lib/currency";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { GalleryUploader } from "@/components/gallery/GalleryUploader";
import { GallerySettingsDrawer } from "@/components/gallery/GallerySettingsDrawer";
import { StorageMeter } from "@/components/gallery/StorageMeter";
import { cn } from "@/lib/utils";

type Filter = "all" | "favorites";

const statusVariant = {
  DRAFT: "secondary",
  PUBLISHED: "success",
  EXPIRED: "destructive",
} as const;

const csvCell = (value: string) => `"${value.replace(/"/g, '""')}"`;

export function GalleryManager({
  data,
  backHref,
  canManageSettings,
  currentUserId,
  readOnly,
}: {
  data: GalleryManagerData;
  backHref: string;
  canManageSettings: boolean;
  currentUserId: string;
  readOnly: boolean;
}) {
  const router = useRouter();
  const { event, gallery, invoice, storageReady } = data;
  const [storageUsed, setStorageUsed] = useState(data.storage.used);
  const [filter, setFilter] = useState<Filter>("all");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<GalleryPhotoItem | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const photos = useMemo(() => gallery?.photos ?? [], [gallery]);
  const favorites = useMemo(() => photos.filter((p) => p.isClientFavorite), [photos]);
  const shown = filter === "favorites" ? favorites : photos;
  const storage = { used: storageUsed, limit: data.storage.limit };
  const liveNow = gallery ? isGalleryLive(gallery.status, gallery.expiresAt) : false;
  const expired =
    !!gallery &&
    (gallery.status === "EXPIRED" || new Date(gallery.expiresAt).getTime() <= Date.now());
  const displayStatus = gallery ? (expired ? "EXPIRED" : gallery.status) : "DRAFT";
  const downloadsLocked = !!gallery?.requirePaidInvoice && !invoice.invoicePaid;

  const flash = (key: string) => {
    setCopied(key);
    setTimeout(() => setCopied(null), 2000);
  };

  const handleCreate = () => {
    setError(null);
    startTransition(async () => {
      const result = await createGallery(event.id);
      if (!result.ok) setError(result.error);
      router.refresh();
    });
  };

  const copyFavorites = async () => {
    try {
      await navigator.clipboard.writeText(favorites.map((p) => p.filename).join("\n"));
      flash("favorites");
    } catch {
      setError("Could not copy to the clipboard.");
    }
  };

  const downloadFavoritesCsv = () => {
    const rows = ["filename,width,height", ...favorites.map((p) => `${csvCell(p.filename)},${p.width},${p.height}`)];
    const blob = new Blob([rows.join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${(gallery?.title ?? "gallery").replace(/[^\w\- ]+/g, "").trim() || "gallery"}-favorites.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const copyShareLink = async () => {
    if (!gallery) return;
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${galleryPath(gallery.slug)}`);
      flash("link");
    } catch {
      setError("Could not copy the link.");
    }
  };

  const confirmDelete = () => {
    if (!pendingDelete) return;
    const photo = pendingDelete;
    setError(null);
    startTransition(async () => {
      const result = await deleteGalleryPhoto({ eventId: event.id, photoId: photo.id });
      if (!result.ok) {
        setError(result.error);
      } else {
        setStorageUsed(result.storageUsedBytes);
      }
      setPendingDelete(null);
      router.refresh();
    });
  };

  const makeCover = (photo: GalleryPhotoItem) => {
    setError(null);
    startTransition(async () => {
      const result = await setGalleryCover({ eventId: event.id, photoId: photo.id });
      if (!result.ok) setError(result.error);
      router.refresh();
    });
  };

  const stats = gallery
    ? [
        { title: "Photos", value: String(photos.length), sub: "In this delivery", icon: Images },
        {
          title: "Client Favorites",
          value: String(favorites.length),
          sub: "Hearted by the client",
          icon: Heart,
        },
        { title: "Views", value: String(gallery.viewCount), sub: "Gallery opens", icon: Eye },
        {
          title: "Downloads",
          value: String(gallery.downloadCount),
          sub: "Photos and ZIPs",
          icon: Download,
        },
      ]
    : [];

  return (
    <div className="flex-1 p-6 space-y-6">
      <div className="flex items-start lg:items-center justify-between gap-4 flex-col lg:flex-row opacity-0 animate-fade-in">
        <div className="min-w-0">
          <Link
            href={backHref}
            className="inline-flex items-center gap-1 text-xs font-sans text-text-muted hover:text-brand transition-colors"
          >
            <ArrowLeft className="w-3 h-3" strokeWidth={2} />
            Back to events
          </Link>
          <div className="flex items-center gap-3 mt-1">
            <h2 className="font-serif text-2xl text-text-primary truncate">
              {gallery?.title ?? event.title}
            </h2>
            {gallery && (
              <Badge variant={statusVariant[displayStatus]}>
                {GALLERY_STATUS_LABEL[displayStatus]}
              </Badge>
            )}
          </div>
          <p className="text-sm font-sans text-text-secondary mt-0.5">
            {event.clientName} · {formatDateLong(event.date)} · {event.location}
          </p>
        </div>
        {gallery && (
          <div className="flex items-center gap-2 flex-wrap">
            <Button variant="outline" size="sm" onClick={copyShareLink}>
              {copied === "link" ? (
                <Check className="w-4 h-4" strokeWidth={2} />
              ) : (
                <ClipboardCopy className="w-4 h-4" strokeWidth={2} />
              )}
              {copied === "link" ? "Copied" : "Copy Link"}
            </Button>
            {liveNow && (
              <Button variant="outline" size="sm" asChild>
                <a href={galleryPath(gallery.slug)} target="_blank" rel="noreferrer">
                  <ExternalLink className="w-4 h-4" strokeWidth={2} />
                  Open
                </a>
              </Button>
            )}
            {canManageSettings && (
              <Button
                size="sm"
                onClick={() => setSettingsOpen(true)}
                disabled={readOnly || gallery.status === "EXPIRED"}
              >
                <Settings2 className="w-4 h-4" strokeWidth={2} />
                Settings
              </Button>
            )}
          </div>
        )}
      </div>

      {error && (
        <div className="flex items-start gap-2 px-3 py-2 rounded-md bg-red-expense-subtle border border-red-expense/30 text-xs font-sans text-red-expense">
          <TriangleAlert className="w-3.5 h-3.5 mt-0.5 shrink-0" strokeWidth={2} />
          {error}
        </div>
      )}

      {!storageReady && (
        <div className="flex items-start gap-2 px-3 py-2 rounded-md bg-warning-subtle border border-warning/30 text-xs font-sans text-warning">
          <TriangleAlert className="w-3.5 h-3.5 mt-0.5 shrink-0" strokeWidth={2} />
          Photo storage is not configured on this server, so uploads and previews are unavailable.
        </div>
      )}

      {!gallery ? (
        <Card className="border-border opacity-0 animate-fade-in-delay-1">
          <CardContent className="p-16 text-center space-y-4">
            <div className="w-12 h-12 rounded-xl bg-brand-subtle border border-brand/20 flex items-center justify-center mx-auto">
              <Images className="w-5 h-5 text-brand" strokeWidth={1.5} />
            </div>
            <div>
              <p className="font-serif text-xl text-text-primary">No gallery yet</p>
              <p className="text-sm font-sans text-text-secondary mt-1 max-w-md mx-auto">
                Create a private gallery to upload the finished photos and share them with{" "}
                {event.clientName}. It expires {data.defaultExpiryDays} days after creation by default.
              </p>
            </div>
            <Button onClick={handleCreate} disabled={isPending || readOnly}>
              {isPending && <Loader2 className="w-4 h-4 animate-spin" strokeWidth={2} />}
              Create Gallery
            </Button>
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
            {stats.map((stat, i) => {
              const Icon = stat.icon;
              return (
                <Card
                  key={stat.title}
                  className="opacity-0 animate-fade-in border-border transition-all duration-200 hover:shadow-card-hover hover:-translate-y-0.5"
                  style={{ animationDelay: `${i * 80}ms` }}
                >
                  <CardHeader className="pb-2">
                    <div className="flex items-center justify-between">
                      <CardTitle className="text-text-secondary">{stat.title}</CardTitle>
                      <div className="w-7 h-7 rounded-md flex items-center justify-center bg-brand-subtle border border-brand/20">
                        <Icon className="w-3.5 h-3.5 text-brand" strokeWidth={1.75} />
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent>
                    <span className="font-serif text-2xl leading-none text-text-primary">
                      {stat.value}
                    </span>
                    <p className="text-[11px] font-sans text-text-muted mt-1.5">{stat.sub}</p>
                  </CardContent>
                </Card>
              );
            })}
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 opacity-0 animate-fade-in-delay-2">
            <div className="xl:col-span-2 space-y-4">
              <GalleryUploader
                eventId={event.id}
                disabled={readOnly || expired || !storageReady}
                onStorageChange={setStorageUsed}
              />
              {expired && (
                <p className="text-xs font-sans text-text-muted">
                  {gallery.status === "EXPIRED"
                    ? "This gallery expired and its photos were removed."
                    : `This gallery passed its expiry date on ${formatDate(gallery.expiresAt)}. Extend it in Settings to keep delivering.`}
                </p>
              )}
            </div>
            <div className="space-y-4">
              <Card className="border-border">
                <CardContent className="p-5 space-y-4">
                  <StorageMeter used={storage.used} limit={storage.limit} />
                  <div className="space-y-2 pt-3 border-t border-border-subtle text-xs font-sans">
                    <div className="flex justify-between gap-3">
                      <span className="text-text-muted">Expires</span>
                      <span className="text-text-primary">{formatDate(gallery.expiresAt)}</span>
                    </div>
                    <div className="flex justify-between gap-3">
                      <span className="text-text-muted">PIN</span>
                      <span className="text-text-primary font-mono">
                        {gallery.pinCode ? gallery.pinCode : canManageSettings ? "None" : "Hidden"}
                      </span>
                    </div>
                    <div className="flex justify-between gap-3">
                      <span className="text-text-muted">Downloads</span>
                      <span
                        className={cn(
                          gallery.allowDownload && !downloadsLocked
                            ? "text-green-profit"
                            : "text-text-secondary"
                        )}
                      >
                        {!gallery.allowDownload
                          ? "Off"
                          : downloadsLocked
                            ? "Locked until paid"
                            : "Allowed"}
                      </span>
                    </div>
                    {gallery.requirePaidInvoice && !invoice.invoicePaid && invoice.hasInvoice && (
                      <div className="flex justify-between gap-3">
                        <span className="text-text-muted">Balance due</span>
                        <span className="text-red-expense">
                          {formatBDTWithDecimals(invoice.balanceDue)}
                        </span>
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>

          <div className="space-y-4 opacity-0 animate-fade-in-delay-3">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-1 p-1 rounded-md bg-surface border border-border">
                {(
                  [
                    { id: "all", label: `All Photos (${photos.length})` },
                    { id: "favorites", label: `Client Favorites (${favorites.length})` },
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
              {filter === "favorites" && favorites.length > 0 && (
                <div className="flex items-center gap-2">
                  <Button variant="outline" size="sm" onClick={copyFavorites}>
                    {copied === "favorites" ? (
                      <Check className="w-4 h-4" strokeWidth={2} />
                    ) : (
                      <ClipboardCopy className="w-4 h-4" strokeWidth={2} />
                    )}
                    {copied === "favorites" ? "Copied" : "Copy Filenames"}
                  </Button>
                  <Button variant="outline" size="sm" onClick={downloadFavoritesCsv}>
                    <Download className="w-4 h-4" strokeWidth={2} />
                    Export CSV
                  </Button>
                </div>
              )}
            </div>

            {shown.length === 0 ? (
              <Card className="border-border">
                <CardContent className="p-12 text-center">
                  <ImageIcon className="w-6 h-6 text-text-muted mx-auto" strokeWidth={1.5} />
                  <p className="text-sm font-sans text-text-secondary mt-2">
                    {filter === "favorites"
                      ? "The client hasn't favorited any photos yet."
                      : "No photos uploaded yet."}
                  </p>
                </CardContent>
              </Card>
            ) : (
              <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3">
                {shown.map((photo) => {
                  const isCover = gallery.coverPhotoId === photo.id;
                  const canDelete =
                    !readOnly && (canManageSettings || photo.uploadedById === currentUserId);
                  return (
                    <div
                      key={photo.id}
                      className="group relative aspect-square rounded-md overflow-hidden bg-surface-raised border border-border"
                    >
                      {photo.previewUrl ? (
                        <img
                          src={photo.previewUrl}
                          alt={photo.filename}
                          loading="lazy"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center">
                          <ImageIcon className="w-5 h-5 text-text-muted" strokeWidth={1.5} />
                        </div>
                      )}
                      <div className="dark absolute top-2 left-2 flex gap-1">
                        {photo.isClientFavorite && (
                          <span className="w-6 h-6 rounded-full bg-black/60 flex items-center justify-center">
                            <Heart className="w-3 h-3 text-brand fill-brand" strokeWidth={2} />
                          </span>
                        )}
                        {isCover && (
                          <span className="px-1.5 h-6 rounded-full bg-black/60 flex items-center text-[10px] font-sans uppercase tracking-widest text-brand">
                            Cover
                          </span>
                        )}
                      </div>
                      <div className="dark absolute inset-x-0 bottom-0 p-2 bg-gradient-to-t from-black/80 to-transparent opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                        <p className="text-[11px] font-sans text-text-primary truncate">
                          {photo.filename}
                        </p>
                        <div className="flex items-center justify-between mt-1">
                          <span className="text-[10px] font-sans text-text-secondary">
                            {photo.width}×{photo.height} · {formatFileSize(photo.sizeBytes)}
                          </span>
                          <div className="flex gap-1">
                            {canManageSettings && !readOnly && !isCover && (
                              <button
                                type="button"
                                onClick={() => makeCover(photo)}
                                disabled={isPending}
                                className="w-6 h-6 rounded-md bg-black/60 text-text-secondary hover:text-brand flex items-center justify-center"
                                aria-label={`Use ${photo.filename} as cover`}
                                title="Use as cover"
                              >
                                <Star className="w-3 h-3" strokeWidth={2} />
                              </button>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => setPendingDelete(photo)}
                                disabled={isPending}
                                className="w-6 h-6 rounded-md bg-black/60 text-text-secondary hover:text-red-expense flex items-center justify-center"
                                aria-label={`Delete ${photo.filename}`}
                                title="Delete photo"
                              >
                                <Trash2 className="w-3 h-3" strokeWidth={2} />
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {settingsOpen && canManageSettings && (
            <GallerySettingsDrawer
              open={settingsOpen}
              onOpenChange={setSettingsOpen}
              eventId={event.id}
              gallery={{
                title: gallery.title,
                slug: gallery.slug,
                status: gallery.status,
                pinCode: gallery.pinCode,
                expiresAt: gallery.expiresAt,
                allowDownload: gallery.allowDownload,
                requirePaidInvoice: gallery.requirePaidInvoice,
              }}
              storage={storage}
              invoice={invoice}
            />
          )}
        </>
      )}

      <Dialog open={!!pendingDelete} onOpenChange={(open) => !open && setPendingDelete(null)}>
        <DialogContent>
          <DialogHeader>
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-md bg-red-expense-subtle border border-red-expense/30 flex items-center justify-center">
                <Trash2 className="w-4 h-4 text-red-expense" strokeWidth={1.75} />
              </div>
              <div>
                <DialogTitle>Delete photo?</DialogTitle>
                <DialogDescription className="mt-1">
                  The original and its preview are removed from storage. This cannot be undone.
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>
          <DialogBody className="space-y-4">
            <p className="text-sm font-sans text-text-secondary">
              <span className="text-text-primary">{pendingDelete?.filename}</span>
              {pendingDelete ? ` · ${formatFileSize(pendingDelete.sizeBytes)}` : ""}
            </p>
            {pendingDelete?.isClientFavorite && (
              <p className="flex items-center gap-1.5 text-xs font-sans text-brand">
                <Lock className="w-3 h-3" strokeWidth={2} />
                The client marked this photo as a favorite.
              </p>
            )}
          </DialogBody>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="ghost" disabled={isPending}>
                Cancel
              </Button>
            </DialogClose>
            <Button variant="destructive" onClick={confirmDelete} disabled={isPending}>
              {isPending && <Loader2 className="w-4 h-4 animate-spin" strokeWidth={2} />}
              Delete Photo
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
