import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getPhotographerCompletedEvents } from "@/lib/data";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (session.user.role !== "ADMIN" && session.user.role !== "OFFICE") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await params;
  const events = await getPhotographerCompletedEvents(id);
  return NextResponse.json({ events });
}
