"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { KeyRound, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CalotypeMark } from "@/components/brand/Logo";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { StudioLetterhead, type StudioBranding } from "@/components/invoice/StudioLetterhead";
import { BRAND_NAME } from "@/lib/brand";
import { unlockGallery } from "@/lib/gallery-public-actions";

export function GalleryPinGate({
  slug,
  title,
  studio,
}: {
  slug: string;
  title: string;
  studio: StudioBranding;
}) {
  const router = useRouter();
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await unlockGallery({ slug, pin });
      if (!result.ok) {
        setError(result.error);
        setPin("");
        return;
      }
      router.refresh();
    });
  };

  return (
    <div className="relative min-h-screen bg-background flex items-center justify-center px-4 py-12">
      <ThemeToggle className="absolute top-4 right-4" />
      <div className="w-full max-w-sm space-y-8 opacity-0 animate-fade-in">
        <StudioLetterhead studio={studio} tone="app" />
        <form
          onSubmit={submit}
          className="rounded-lg border border-border bg-surface p-6 space-y-4 shadow-card"
        >
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-md bg-brand-subtle border border-brand/20 flex items-center justify-center">
              <KeyRound className="w-4 h-4 text-brand" strokeWidth={1.75} />
            </div>
            <div className="min-w-0">
              <p className="font-serif text-xl text-text-primary leading-tight truncate">{title}</p>
              <p className="text-xs font-sans text-text-muted mt-0.5">
                This gallery is private. Enter the PIN from your photographer.
              </p>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="gallery-pin">Gallery PIN</Label>
            <Input
              id="gallery-pin"
              inputMode="numeric"
              autoComplete="one-time-code"
              autoFocus
              required
              minLength={4}
              maxLength={6}
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
              className="font-mono tracking-[0.5em] text-center text-lg"
            />
          </div>
          {error && (
            <p className="text-xs font-sans text-red-expense bg-red-expense-subtle border border-red-expense/30 rounded-md px-3 py-2">
              {error}
            </p>
          )}
          <Button type="submit" className="w-full" disabled={isPending || pin.length < 4}>
            {isPending && <Loader2 className="w-4 h-4 animate-spin" strokeWidth={2} />}
            View Gallery
          </Button>
        </form>
        <p className="flex items-center justify-center gap-1.5 text-[11px] font-sans text-text-muted">
          Delivered with
          <CalotypeMark className="w-3.5 h-3.5" />
          <span className="font-serif text-xs text-text-secondary">{BRAND_NAME}</span>
        </p>
      </div>
    </div>
  );
}
