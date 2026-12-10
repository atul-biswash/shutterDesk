"use client";

import { useCallback, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, CheckCircle2, ImagePlus, Loader2, UploadCloud, X } from "lucide-react";
import {
  commitGalleryUploads,
  requestGalleryUploads,
  type CommitUploadInput,
} from "@/lib/gallery-actions";
import {
  ACCEPTED_PHOTO_TYPES,
  MAX_PHOTO_BYTES,
  PREVIEW_CONTENT_TYPE,
  PREVIEW_MAX_WIDTH,
  PREVIEW_QUALITY,
  UPLOAD_CONCURRENCY,
  formatFileSize,
} from "@/lib/gallery";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type ItemStatus = "preparing" | "queued" | "uploading" | "saving" | "done" | "error";

type QueueItem = {
  key: string;
  name: string;
  size: number;
  status: ItemStatus;
  progress: number;
  error?: string;
};

type Prepared = {
  key: string;
  file: File;
  preview: Blob;
  width: number;
  height: number;
};

const PREVIEW_WORKERS = 2;
const PRESIGN_GROUP_SIZE = 12;

const statusLabel: Record<ItemStatus, string> = {
  preparing: "Creating preview",
  queued: "Waiting",
  uploading: "Uploading",
  saving: "Saving",
  done: "Uploaded",
  error: "Failed",
};

async function createPreview(file: File) {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const scale = Math.min(1, PREVIEW_MAX_WIDTH / bitmap.width);
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas is not available in this browser.");
    context.imageSmoothingQuality = "high";
    context.drawImage(bitmap, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, PREVIEW_CONTENT_TYPE, PREVIEW_QUALITY)
    );
    if (!blob || blob.type !== PREVIEW_CONTENT_TYPE) {
      throw new Error("This browser cannot create WebP previews. Use Chrome, Edge or Firefox.");
    }
    return { preview: blob, width: bitmap.width, height: bitmap.height };
  } finally {
    bitmap.close();
  }
}

function putWithProgress(
  url: string,
  body: Blob,
  contentType: string,
  onProgress: (loaded: number) => void
) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("Content-Type", contentType);
    xhr.upload.onprogress = (event) => onProgress(event.loaded);
    xhr.onload = () =>
      xhr.status >= 200 && xhr.status < 300
        ? resolve()
        : reject(new Error(`Storage rejected the upload (${xhr.status}).`));
    xhr.onerror = () => reject(new Error("Network error during upload."));
    xhr.send(body);
  });
}

async function runPool<T>(items: T[], limit: number, worker: (item: T) => Promise<void>) {
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const item = items[next++];
        await worker(item);
      }
    })
  );
}

const chunk = <T,>(items: T[], size: number) =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, i) =>
    items.slice(i * size, i * size + size)
  );

export function GalleryUploader({
  eventId,
  disabled,
  onStorageChange,
}: {
  eventId: string;
  disabled?: boolean;
  onStorageChange: (used: number) => void;
}) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<QueueItem[]>([]);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "error" | "success"; text: string } | null>(null);

  const update = useCallback((key: string, patch: Partial<QueueItem>) => {
    setItems((current) =>
      current.map((item) => (item.key === key ? { ...item, ...patch } : item))
    );
  }, []);

  const failMany = useCallback((keys: string[], error: string) => {
    const set = new Set(keys);
    setItems((current) =>
      current.map((item) =>
        set.has(item.key) ? { ...item, status: "error", error } : item
      )
    );
  }, []);

  const uploadBatch = useCallback(
    async (batch: Prepared[]) => {
      const tickets = await requestGalleryUploads({
        eventId,
        files: batch.map((p) => ({
          filename: p.file.name,
          contentType: p.file.type,
          sizeBytes: p.file.size,
          previewSizeBytes: p.preview.size,
        })),
      });
      if (!tickets.ok) {
        failMany(batch.map((p) => p.key), tickets.error);
        return { committed: 0, error: tickets.error };
      }

      const uploaded: CommitUploadInput[] = [];
      const uploadedKeys: string[] = [];
      const work = batch.map((prepared, index) => ({ prepared, ticket: tickets.uploads[index] }));

      await runPool(work, UPLOAD_CONCURRENCY, async ({ prepared, ticket }) => {
        const total = prepared.file.size + prepared.preview.size;
        update(prepared.key, { status: "uploading", progress: 0 });
        try {
          await putWithProgress(ticket.previewUrl, prepared.preview, PREVIEW_CONTENT_TYPE, (loaded) =>
            update(prepared.key, { progress: Math.round((loaded / total) * 100) })
          );
          await putWithProgress(ticket.originalUrl, prepared.file, prepared.file.type, (loaded) =>
            update(prepared.key, {
              progress: Math.round(((prepared.preview.size + loaded) / total) * 100),
            })
          );
          update(prepared.key, { status: "saving", progress: 100 });
          uploaded.push({
            id: ticket.id,
            filename: prepared.file.name,
            width: prepared.width,
            height: prepared.height,
          });
          uploadedKeys.push(prepared.key);
        } catch (e) {
          update(prepared.key, {
            status: "error",
            error: e instanceof Error ? e.message : "Upload failed.",
          });
        }
      });

      if (uploaded.length === 0) return { committed: 0, error: null };

      const commit = await commitGalleryUploads({ eventId, uploads: uploaded });
      if (!commit.ok) {
        failMany(uploadedKeys, commit.error);
        return { committed: 0, error: commit.error };
      }
      onStorageChange(commit.storageUsedBytes);
      setItems((current) =>
        current.map((item) =>
          uploadedKeys.includes(item.key) ? { ...item, status: "done", progress: 100 } : item
        )
      );
      return { committed: commit.committed, error: null };
    },
    [eventId, failMany, onStorageChange, update]
  );

  const handleFiles = useCallback(
    async (fileList: FileList | File[]) => {
      if (busy || disabled) return;
      const files = Array.from(fileList);
      if (files.length === 0) return;
      setMessage(null);

      const accepted: { key: string; file: File }[] = [];
      const rejected: QueueItem[] = [];
      files.forEach((file, index) => {
        const key = `${Date.now()}-${index}-${file.name}`;
        const base = { key, name: file.name, size: file.size, progress: 0 };
        if (!ACCEPTED_PHOTO_TYPES.includes(file.type as (typeof ACCEPTED_PHOTO_TYPES)[number])) {
          rejected.push({ ...base, status: "error", error: "Only JPEG photos can be delivered." });
        } else if (file.size > MAX_PHOTO_BYTES) {
          rejected.push({
            ...base,
            status: "error",
            error: `Larger than ${formatFileSize(MAX_PHOTO_BYTES)}.`,
          });
        } else {
          accepted.push({ key, file });
        }
      });

      setItems((current) => [
        ...rejected,
        ...accepted.map(({ key, file }) => ({
          key,
          name: file.name,
          size: file.size,
          status: "preparing" as const,
          progress: 0,
        })),
        ...current.filter((item) => item.status !== "done"),
      ]);
      if (accepted.length === 0) return;

      setBusy(true);
      let committed = 0;
      let lastError: string | null = null;
      try {
        for (const group of chunk(accepted, PRESIGN_GROUP_SIZE)) {
          const prepared: Prepared[] = [];
          await runPool(group, PREVIEW_WORKERS, async ({ key, file }) => {
            try {
              const result = await createPreview(file);
              prepared.push({ key, file, ...result });
              update(key, { status: "queued" });
            } catch (e) {
              update(key, {
                status: "error",
                error: e instanceof Error ? e.message : "Could not read this photo.",
              });
            }
          });
          if (prepared.length === 0) continue;
          const outcome = await uploadBatch(prepared);
          committed += outcome.committed;
          if (outcome.error) lastError = outcome.error;
        }
      } finally {
        setBusy(false);
        router.refresh();
      }

      if (lastError) {
        setMessage({ tone: "error", text: lastError });
      } else if (committed > 0) {
        setMessage({
          tone: "success",
          text: `${committed} photo${committed === 1 ? "" : "s"} added to the gallery.`,
        });
      }
    },
    [busy, disabled, router, update, uploadBatch]
  );

  const visible = items.filter((item) => item.status !== "done").slice(0, 50);
  const doneCount = items.filter((item) => item.status === "done").length;

  return (
    <div className="space-y-3">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          void handleFiles(e.dataTransfer.files);
        }}
        className={cn(
          "rounded-lg border-2 border-dashed p-8 text-center transition-colors",
          disabled
            ? "border-border-subtle opacity-60"
            : dragging
              ? "border-amber bg-amber-subtle"
              : "border-border hover:border-amber/40"
        )}
      >
        <div className="w-11 h-11 rounded-xl bg-amber-subtle border border-amber/20 flex items-center justify-center mx-auto">
          {busy ? (
            <Loader2 className="w-5 h-5 text-amber animate-spin" strokeWidth={1.75} />
          ) : (
            <UploadCloud className="w-5 h-5 text-amber" strokeWidth={1.75} />
          )}
        </div>
        <p className="font-serif text-lg text-text-primary mt-3">
          {busy ? "Uploading photos…" : "Drop photos here"}
        </p>
        <p className="text-xs font-sans text-text-muted mt-1">
          JPEG originals up to {formatFileSize(MAX_PHOTO_BYTES)} each. Web previews are created in your browser.
        </p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="mt-4"
          disabled={busy || disabled}
          onClick={() => inputRef.current?.click()}
        >
          <ImagePlus className="w-4 h-4" strokeWidth={2} />
          Choose Photos
        </Button>
        <input
          ref={inputRef}
          type="file"
          accept={ACCEPTED_PHOTO_TYPES.join(",")}
          multiple
          className="hidden"
          onChange={(e) => {
            if (e.target.files) void handleFiles(e.target.files);
            e.target.value = "";
          }}
        />
      </div>

      {message && (
        <div
          className={cn(
            "flex items-start gap-2 px-3 py-2 rounded-md border text-xs font-sans",
            message.tone === "error"
              ? "bg-red-expense-subtle border-red-expense/30 text-red-expense"
              : "bg-green-profit-subtle border-green-profit/30 text-green-profit"
          )}
        >
          {message.tone === "error" ? (
            <AlertCircle className="w-3.5 h-3.5 mt-0.5 shrink-0" strokeWidth={2} />
          ) : (
            <CheckCircle2 className="w-3.5 h-3.5 mt-0.5 shrink-0" strokeWidth={2} />
          )}
          <span className="flex-1">{message.text}</span>
          <button type="button" onClick={() => setMessage(null)} aria-label="Dismiss">
            <X className="w-3.5 h-3.5" strokeWidth={2} />
          </button>
        </div>
      )}

      {visible.length > 0 && (
        <div className="space-y-1.5 max-h-72 overflow-y-auto pr-1">
          {visible.map((item) => (
            <div
              key={item.key}
              className="px-3 py-2 rounded-md bg-surface-raised border border-border-subtle"
            >
              <div className="flex items-center justify-between gap-3">
                <p className="text-xs font-sans text-text-primary truncate">{item.name}</p>
                <span
                  className={cn(
                    "text-[10px] font-sans uppercase tracking-widest shrink-0",
                    item.status === "error" ? "text-red-expense" : "text-text-muted"
                  )}
                >
                  {statusLabel[item.status]}
                  {item.status === "uploading" ? ` ${item.progress}%` : ""}
                </span>
              </div>
              {item.status === "error" ? (
                <p className="text-[11px] font-sans text-red-expense mt-1">{item.error}</p>
              ) : (
                <div className="h-1 mt-2 rounded-full bg-surface overflow-hidden">
                  <div
                    className={cn(
                      "h-full rounded-full transition-all duration-200",
                      item.status === "saving" ? "bg-green-profit" : "bg-amber"
                    )}
                    style={{ width: `${item.progress}%` }}
                  />
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {doneCount > 0 && !busy && (
        <p className="text-[11px] font-sans text-text-muted">
          {doneCount} photo{doneCount === 1 ? "" : "s"} uploaded this session.
        </p>
      )}
    </div>
  );
}
