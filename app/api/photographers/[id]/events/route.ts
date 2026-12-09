import { NextResponse } from "next/server";
import { getPhotographerCompletedEvents } from "@/lib/data";
import { UnauthorizedError, requireStaff } from "@/lib/tenant";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  let organizationId: string;
  try {
    ({ organizationId } = await requireStaff({ allowReadOnly: true }));
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    throw error;
  }

  const { id } = await params;
  const events = await getPhotographerCompletedEvents(organizationId, id);
  return NextResponse.json({ events });
}
