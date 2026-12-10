"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, Loader2, Settings2 } from "lucide-react";
import type { GalleryStatus } from "@prisma/client";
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
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { StorageMeter } from "@/components/gallery/StorageMeter";
import { updateGallerySettings } from "@/lib/gallery-actions";
import {
  MAX_GALLERY_TITLE_LENGTH,
  PIN_PATTERN,
  galleryPath,
  toDateInputValue,
} from "@/lib/gallery";
import { formatBDTWithDecimals } from "@/lib/currency";

export type GallerySettingsValue = {
  title: string;
  slug: string;
  status: GalleryStatus;
  pinCode: string | null;
  expiresAt: Date;
  allowDownload: boolean;
  requirePaidInvoice: boolean;
};

const endOfDayIso = (value: string) => new Date(`${value}T23:59:59`).toISOString();

function SettingRow({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-4 py-3 border-b border-border-subtle last:border-b-0">
      <div className="min-w-0">
        <p className="text-sm font-sans text-text-primary">{title}</p>
        <p className="text-[11px] font-sans text-text-muted mt-0.5 leading-relaxed">
          {description}
        </p>
      </div>
      <div className="shrink-0 pt-0.5">{children}</div>
    </div>
  );
}

export function GallerySettingsDrawer({
  open,
  onOpenChange,
  eventId,
  gallery,
  storage,
  invoice,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  eventId: string;
  gallery: GallerySettingsValue;
  storage: { used: number; limit: number };
  invoice: { hasInvoice: boolean; invoicePaid: boolean; balanceDue: number };
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [title, setTitle] = useState(gallery.title);
  const [publish, setPublish] = useState(gallery.status === "PUBLISHED");
  const [pinCode, setPinCode] = useState(gallery.pinCode ?? "");
  const [expiresOn, setExpiresOn] = useState(toDateInputValue(gallery.expiresAt));
  const [allowDownload, setAllowDownload] = useState(gallery.allowDownload);
  const [requirePaidInvoice, setRequirePaidInvoice] = useState(gallery.requirePaidInvoice);

  const shareUrl =
    typeof window === "undefined"
      ? galleryPath(gallery.slug)
      : `${window.location.origin}${galleryPath(gallery.slug)}`;

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Could not copy the link. Select it and copy it manually.");
    }
  };

  const save = () => {
    setError(null);
    if (pinCode && !PIN_PATTERN.test(pinCode)) {
      setError("PIN must be 4 to 6 digits.");
      return;
    }
    if (!expiresOn) {
      setError("Choose an expiry date.");
      return;
    }
    startTransition(async () => {
      const result = await updateGallerySettings({
        eventId,
        title,
        publish,
        pinCode,
        expiresAt: endOfDayIso(expiresOn),
        allowDownload,
        requirePaidInvoice,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      onOpenChange(false);
      router.refresh();
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="left-auto right-0 top-0 translate-x-0 translate-y-0 h-screen max-h-screen max-w-md sm:rounded-none rounded-none border-y-0 border-r-0 flex flex-col gap-0 data-[state=open]:zoom-in-100 data-[state=closed]:zoom-out-100 data-[state=open]:slide-in-from-right data-[state=closed]:slide-out-to-right">
        <DialogHeader>
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-md bg-amber-subtle border border-amber/20 flex items-center justify-center">
              <Settings2 className="w-4 h-4 text-amber" strokeWidth={1.75} />
            </div>
            <div>
              <DialogTitle>Gallery Settings</DialogTitle>
              <DialogDescription className="mt-1">
                Control who can see and download this delivery.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <DialogBody className="space-y-4 flex-1 overflow-y-auto">
          <div className="space-y-1.5">
            <Label htmlFor="gallery-title">Gallery title</Label>
            <Input
              id="gallery-title"
              value={title}
              maxLength={MAX_GALLERY_TITLE_LENGTH}
              onChange={(e) => setTitle(e.target.value)}
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="gallery-link">Share link</Label>
            <div className="flex gap-2">
              <Input id="gallery-link" value={shareUrl} readOnly className="font-mono text-xs" />
              <Button type="button" variant="outline" size="sm" onClick={copyLink}>
                {copied ? (
                  <Check className="w-4 h-4" strokeWidth={2} />
                ) : (
                  <Copy className="w-4 h-4" strokeWidth={2} />
                )}
                {copied ? "Copied" : "Copy"}
              </Button>
            </div>
          </div>

          <div className="rounded-md border border-border bg-surface-raised px-4">
            <SettingRow
              title="Published"
              description="Draft galleries return 404 to clients. Publish when the delivery is ready."
            >
              <Switch checked={publish} onCheckedChange={setPublish} aria-label="Published" />
            </SettingRow>
            <SettingRow
              title="Allow downloads"
              description="Let clients download full-resolution originals and the ZIP."
            >
              <Switch
                checked={allowDownload}
                onCheckedChange={setAllowDownload}
                aria-label="Allow downloads"
              />
            </SettingRow>
            <SettingRow
              title="Lock downloads until invoice is PAID"
              description={
                !invoice.hasInvoice
                  ? "No invoice exists for this event yet, so downloads stay locked while this is on."
                  : invoice.invoicePaid
                    ? "The invoice is paid, so downloads are unlocked."
                    : `Balance due: ${formatBDTWithDecimals(invoice.balanceDue)}. Clients can still view and favorite.`
              }
            >
              <Switch
                checked={requirePaidInvoice}
                onCheckedChange={setRequirePaidInvoice}
                aria-label="Lock downloads until invoice is paid"
              />
            </SettingRow>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="gallery-pin">PIN (optional)</Label>
              <Input
                id="gallery-pin"
                inputMode="numeric"
                autoComplete="off"
                placeholder="4–6 digits"
                maxLength={6}
                value={pinCode}
                onChange={(e) => setPinCode(e.target.value.replace(/\D/g, ""))}
                className="font-mono tracking-widest"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="gallery-expiry">Expires on</Label>
              <Input
                id="gallery-expiry"
                type="date"
                value={expiresOn}
                min={toDateInputValue(new Date())}
                onChange={(e) => setExpiresOn(e.target.value)}
                required
              />
            </div>
          </div>
          <p className="text-[11px] font-sans text-text-muted -mt-2">
            On the expiry date the gallery closes and its photos are deleted to free storage.
          </p>

          <div className="rounded-md border border-border bg-surface-raised p-4">
            <StorageMeter used={storage.used} limit={storage.limit} />
          </div>

          {error && (
            <p className="text-xs font-sans text-red-expense bg-red-expense-subtle border border-red-expense/30 rounded-md px-3 py-2">
              {error}
            </p>
          )}
        </DialogBody>

        <DialogFooter className="pt-4">
          <DialogClose asChild>
            <Button type="button" variant="ghost" disabled={isPending}>
              Cancel
            </Button>
          </DialogClose>
          <Button type="button" onClick={save} disabled={isPending || !title.trim()}>
            {isPending && <Loader2 className="w-4 h-4 animate-spin" strokeWidth={2} />}
            Save Settings
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
