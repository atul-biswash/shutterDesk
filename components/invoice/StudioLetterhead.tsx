import { Aperture } from "lucide-react";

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

export function StudioLetterhead({ studio }: { studio: StudioBranding }) {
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
          className="h-24 w-auto max-w-[260px] object-contain -ml-1"
        />
      ) : (
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-md border-2 border-paper-ink flex items-center justify-center">
            <Aperture className="w-6 h-6 text-paper-ink" strokeWidth={1.5} />
          </div>
          <p className="font-serif text-3xl text-paper-ink leading-none">
            {studio.name}
          </p>
        </div>
      )}
      <p className="text-[10px] font-sans uppercase tracking-[0.3em] text-paper-subtle mt-3">
        {studio.tagline || DEFAULT_TAGLINE}
      </p>
      {(addressLines.length > 0 || contact) && (
        <div className="mt-3 text-[11px] font-sans text-paper-muted space-y-0.5 leading-relaxed">
          {addressLines.map((line) => (
            <p key={line}>{line}</p>
          ))}
          {contact && <p>{contact}</p>}
        </div>
      )}
    </div>
  );
}
