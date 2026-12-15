import { notFound } from "next/navigation";
import { Sparkles } from "lucide-react";
import { Header } from "@/components/layout/Header";
import { getOrganizationProfile } from "@/lib/data";
import { getAdminPageTenant } from "@/lib/tenant";
import { BRAND_NAME } from "@/lib/brand";
import { StudioSettingsForm } from "./StudioSettingsForm";

export default async function StudioSettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ welcome?: string }>;
}) {
  const tenant = await getAdminPageTenant();
  const { welcome } = await searchParams;
  const studio = await getOrganizationProfile(tenant.organizationId);
  if (!studio) notFound();

  return (
    <div className="flex flex-col min-h-screen">
      <Header
        title="Studio Settings"
        subtitle="Your studio profile and invoice letterhead"
      />

      <div className="flex-1 p-6 space-y-5">
        {welcome === "1" && (
          <div className="flex items-start gap-3 px-4 py-3 rounded-md bg-brand-subtle border border-brand/20 opacity-0 animate-fade-in">
            <Sparkles className="w-4 h-4 text-brand mt-0.5 shrink-0" strokeWidth={1.75} />
            <p className="text-sm font-sans text-text-secondary leading-relaxed">
              Welcome to {BRAND_NAME}! Your studio is ready and your free trial
              has started. Add your letterhead details below, then invite your
              team from <span className="text-brand">Users</span>.
            </p>
          </div>
        )}

        <div className="opacity-0 animate-fade-in">
          <h2 className="font-serif text-2xl text-text-primary">
            Studio Profile
          </h2>
          <p className="text-sm font-sans text-text-secondary mt-0.5">
            Workspace ID{" "}
            <span className="font-mono text-text-primary">{studio.slug}</span>
          </p>
        </div>

        <div className="opacity-0 animate-fade-in-delay-1">
          <StudioSettingsForm
            readOnly={tenant.access !== "full"}
            initial={{
              name: studio.name,
              tagline: studio.tagline ?? "",
              logoUrl: studio.logoUrl ?? "",
              address: studio.address ?? "",
              phone: studio.phone ?? "",
              email: studio.email ?? "",
              invoiceFooter: studio.invoiceFooter ?? "",
            }}
          />
        </div>
      </div>
    </div>
  );
}
