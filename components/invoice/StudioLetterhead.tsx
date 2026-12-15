import { Aperture } from "lucide-react";
import { cn } from "@/lib/utils";

export type StudioBranding = {
  name: string;
  tagline: string | null;
  logoUrl: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
};

export const DEFAULT_TAGLINE = "Photography Studio";
export const DEFAULT_INVOICE_FOOTER = "Capturing moments · Crafting memories";

const tones = {
  paper: {
    logo: "-ml-1",
    mark: "border-paper-ink",
    icon: "text-paper-ink",
    name: "text-paper-ink",
    tagline: "text-paper-subtle",
    details: "text-paper-muted",
  },
  app: {
    logo: "-ml-1 dark:ml-0 dark:rounded-lg dark:bg-paper dark:px-4 dark:py-2 dark:shadow-card",
    mark: "border-brand/60 bg-brand-subtle",
    icon: "text-brand",
    name: "text-text-primary",
    tagline: "text-brand",
    details: "text-text-secondary",
  },
} as const;

export function StudioLetterhead({
  studio,
  tone = "paper",
}: {
  studio: StudioBranding;
  tone?: keyof typeof tones;
}) {
  const colors = tones[tone];
  const contact = [studio.email, studio.phone].filter(Boolean).join(" · ");
  const addressLines = (studio.address ?? "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

  return (
    <div>
      {studio.logoUrl ? (
        <img
          src={studio.logoUrl}
          alt={studio.name}
          className={cn("h-24 w-auto max-w-[260px] object-contain", colors.logo)}
        />
      ) : (
        <div className="flex items-center gap-3">
          <div
            className={cn(
              "w-12 h-12 rounded-md border-2 flex items-center justify-center",
              colors.mark
            )}
          >
            <Aperture className={cn("w-6 h-6", colors.icon)} strokeWidth={1.5} />
          </div>
          <p className={cn("font-serif text-3xl leading-none", colors.name)}>
            {studio.name}
          </p>
        </div>
      )}
      <p
        className={cn(
          "text-[10px] font-sans uppercase tracking-[0.3em] mt-3",
          colors.tagline
        )}
      >
        {studio.tagline || DEFAULT_TAGLINE}
      </p>
      {(addressLines.length > 0 || contact) && (
        <div
          className={cn(
            "mt-3 text-[11px] font-sans space-y-0.5 leading-relaxed",
            colors.details
          )}
        >
          {addressLines.map((line) => (
            <p key={line}>{line}</p>
          ))}
          {contact && <p>{contact}</p>}
        </div>
      )}
    </div>
  );
}
