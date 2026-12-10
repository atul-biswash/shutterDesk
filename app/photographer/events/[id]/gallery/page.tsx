import { notFound, redirect } from "next/navigation";
import { Header } from "@/components/layout/Header";
import { GalleryManager } from "@/components/gallery/GalleryManager";
import { getGalleryManagerData } from "@/lib/data";
import { getPageTenant } from "@/lib/tenant";
import { isStaffRole } from "@/lib/roles";

export default async function PhotographerEventGalleryPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const tenant = await getPageTenant();
  if (isStaffRole(tenant.role)) redirect(`/admin/events/${encodeURIComponent(id)}/gallery`);
  if (tenant.role !== "PHOTOGRAPHER") notFound();

  const data = await getGalleryManagerData(tenant.organizationId, id, {
    photographerId: tenant.userId,
  });
  if (!data) notFound();

  const gallery = data.gallery ? { ...data.gallery, pinCode: null } : null;

  return (
    <div className="flex flex-col min-h-screen">
      <Header title="Photo Gallery" subtitle={`Upload the finished photos for ${data.event.title}`} />
      <GalleryManager
        data={{ ...data, gallery }}
        backHref="/photographer"
        canManageSettings={false}
        currentUserId={tenant.userId}
        readOnly={tenant.access !== "full"}
      />
    </div>
  );
}
