import { cache } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { GalleryPinGate } from "@/components/gallery/GalleryPinGate";
import { PublicGallery } from "@/components/gallery/PublicGallery";
import type { StudioBranding } from "@/components/invoice/StudioLetterhead";
import {
  getOrganizationProfile,
  getPublicGalleryContent,
  type OrganizationProfile,
} from "@/lib/data";
import {
  findLiveGallery,
  hasGalleryAccess,
  recordGalleryView,
} from "@/lib/gallery-server";

export const dynamic = "force-dynamic";

const branding = (studio: OrganizationProfile): StudioBranding => ({
  name: studio.name,
  tagline: studio.tagline,
  logoUrl: studio.logoUrl,
  address: studio.address,
  phone: studio.phone,
  email: studio.email,
});

const loadGallery = cache((slug: string) => findLiveGallery(slug));

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const gallery = await loadGallery(slug);
  return {
    title: gallery ? `${gallery.title} · Client Gallery` : "Gallery not found",
    robots: { index: false, follow: false },
  };
}

export default async function PublicGalleryPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const gallery = await loadGallery(slug);
  if (!gallery) notFound();

  if (!(await hasGalleryAccess(gallery))) {
    const studio = await getOrganizationProfile(gallery.organizationId);
    if (!studio) notFound();
    return <GalleryPinGate slug={gallery.slug} title={gallery.title} studio={branding(studio)} />;
  }

  const content = await getPublicGalleryContent(gallery);
  if (!content) notFound();
  await recordGalleryView(gallery);

  const cover =
    content.photos.find((p) => p.id === gallery.coverPhotoId) ?? content.photos[0] ?? null;
  const downloadsLocked = gallery.requirePaidInvoice && !content.invoice.invoicePaid;

  return (
    <PublicGallery
      slug={gallery.slug}
      title={gallery.title}
      expiresAt={gallery.expiresAt}
      event={content.event}
      studio={branding(content.organization)}
      photos={content.photos}
      coverUrl={cover?.previewUrl ?? null}
      allowDownload={gallery.allowDownload && content.storageReady}
      downloadsLocked={downloadsLocked}
      invoice={content.invoice}
    />
  );
}
