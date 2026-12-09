"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  Loader2,
  Save,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  DEFAULT_INVOICE_FOOTER,
  StudioLetterhead,
} from "@/components/invoice/StudioLetterhead";
import { updateOrganizationProfile } from "@/lib/actions";

export type StudioSettingsValues = {
  name: string;
  tagline: string;
  logoUrl: string;
  address: string;
  phone: string;
  email: string;
  invoiceFooter: string;
};

export function StudioSettingsForm({
  initial,
  readOnly,
}: {
  initial: StudioSettingsValues;
  readOnly: boolean;
}) {
  const router = useRouter();
  const { update: refreshSession } = useSession();
  const [values, setValues] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [isPending, startTransition] = useTransition();

  const field =
    (key: keyof StudioSettingsValues) =>
    (
      e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
    ) => {
      setSaved(false);
      setValues((prev) => ({ ...prev, [key]: e.target.value }));
    };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaved(false);

    startTransition(async () => {
      const result = await updateOrganizationProfile(values);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setSaved(true);
      await refreshSession();
      router.refresh();
    });
  };

  const disabled = isPending || readOnly;

  return (
    <div className="grid grid-cols-1 xl:grid-cols-5 gap-5">
      <Card className="border-border xl:col-span-3">
        <CardContent className="p-6">
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="flex items-start gap-3 pb-1">
              <div className="w-9 h-9 rounded-md bg-amber-subtle border border-amber/30 flex items-center justify-center shrink-0">
                <Building2 className="w-4 h-4 text-amber" strokeWidth={1.75} />
              </div>
              <p className="text-xs font-sans text-text-muted leading-relaxed pt-1">
                These details appear on your printed invoices and invoice
                emails sent to clients.
              </p>
            </div>

            {error && (
              <div className="flex items-start gap-2 px-3 py-2.5 rounded-md bg-red-expense-subtle border border-red-expense/30 text-red-expense">
                <AlertCircle
                  className="w-3.5 h-3.5 shrink-0 mt-0.5"
                  strokeWidth={2}
                />
                <p className="text-xs font-sans leading-relaxed">{error}</p>
              </div>
            )}

            {saved && (
              <div className="flex items-center gap-2 px-3 py-2.5 rounded-md bg-green-profit-subtle border border-green-profit/30 text-green-profit">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />
                <p className="text-xs font-sans">Studio profile saved.</p>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="studio-name">Studio Name</Label>
                <Input
                  id="studio-name"
                  value={values.name}
                  onChange={field("name")}
                  required
                  maxLength={120}
                  disabled={disabled}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="studio-tagline">Tagline</Label>
                <Input
                  id="studio-tagline"
                  placeholder="Photography Studio"
                  value={values.tagline}
                  onChange={field("tagline")}
                  maxLength={160}
                  disabled={disabled}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="studio-email">Contact Email</Label>
                <Input
                  id="studio-email"
                  type="email"
                  value={values.email}
                  onChange={field("email")}
                  disabled={disabled}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="studio-phone">Phone</Label>
                <Input
                  id="studio-phone"
                  type="tel"
                  value={values.phone}
                  onChange={field("phone")}
                  maxLength={40}
                  disabled={disabled}
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="studio-address">Address</Label>
              <Textarea
                id="studio-address"
                rows={3}
                placeholder="One line per row as it should appear on invoices"
                value={values.address}
                onChange={field("address")}
                maxLength={300}
                disabled={disabled}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="studio-logo">Logo URL</Label>
              <Input
                id="studio-logo"
                placeholder="https://example.com/logo.png"
                value={values.logoUrl}
                onChange={field("logoUrl")}
                maxLength={500}
                disabled={disabled}
              />
              <p className="text-[11px] font-sans text-text-muted">
                Use an https:// image link. Leave empty to show your studio
                name instead.
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="studio-footer">Invoice Footer Note</Label>
              <Input
                id="studio-footer"
                placeholder={DEFAULT_INVOICE_FOOTER}
                value={values.invoiceFooter}
                onChange={field("invoiceFooter")}
                maxLength={300}
                disabled={disabled}
              />
            </div>

            <div className="flex justify-end pt-2">
              <Button type="submit" disabled={disabled}>
                {isPending ? (
                  <Loader2 className="w-4 h-4 animate-spin" strokeWidth={2} />
                ) : (
                  <Save className="w-4 h-4" strokeWidth={2} />
                )}
                {isPending ? "Saving…" : "Save changes"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card className="border-border xl:col-span-2 self-start">
        <CardHeader className="pb-3">
          <CardTitle className="text-[10px] font-sans uppercase tracking-widest text-text-muted">
            Letterhead Preview
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="bg-paper text-paper-ink rounded-md border border-paper-line p-6">
            <div className="border-b-2 border-paper-ink pb-5">
              <StudioLetterhead
                studio={{
                  name: values.name || "Your Studio",
                  tagline: values.tagline || null,
                  logoUrl: values.logoUrl || null,
                  address: values.address || null,
                  phone: values.phone || null,
                  email: values.email || null,
                }}
              />
            </div>
            <p className="font-serif text-sm text-paper-ink italic text-center mt-5">
              Thank you for choosing {values.name || "your studio"}.
            </p>
            <p className="text-[9px] font-sans uppercase tracking-[0.3em] text-paper-subtle text-center mt-1.5">
              {values.invoiceFooter || DEFAULT_INVOICE_FOOTER}
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
