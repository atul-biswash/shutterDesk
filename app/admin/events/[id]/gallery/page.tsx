import { notFound } from "next/navigation";
import { Header } from "@/components/layout/Header";
import { GalleryManager } from "@/components/gallery/GalleryManager";
import { getGalleryManagerData } from "@/lib/data";
import { getStaffPageTenant } from "@/lib/tenant";

export default async function EventGalleryPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const tenant = await getStaffPageTenant();
  const data = await getGalleryManagerData(tenant.organizationId, id);
  if (!data) notFound();

  return (
    <div className="flex flex-col min-h-screen">
      <Header title="Photo Gallery" subtitle={`Client delivery for ${data.event.title}`} />
      <GalleryManager
        data={data}
        backHref="/admin/events"
        canManageSettings
        currentUserId={tenant.userId}
        readOnly={tenant.access !== "full"}
      />
    </div>
  );
}
