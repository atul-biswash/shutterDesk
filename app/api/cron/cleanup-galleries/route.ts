import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { expireDueGalleries } from "@/lib/gallery-server";
import { isR2Configured } from "@/lib/storage/r2";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const isAuthorized = (header: string | null, secret: string) => {
  const given = Buffer.from(header ?? "");
  const wanted = Buffer.from(`Bearer ${secret}`);
  return given.length === wanted.length && timingSafeEqual(given, wanted);
};

async function handle(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return NextResponse.json(
      { error: "Gallery cleanup is not configured." },
      { status: 503 }
    );
  }
  if (!isAuthorized(request.headers.get("authorization"), secret)) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }
  if (!isR2Configured()) {
    return NextResponse.json(
      { error: "Photo storage is not configured." },
      { status: 503 }
    );
  }

  const report = await expireDueGalleries();
  return NextResponse.json(report, {
    status: report.failures.length > 0 ? 207 : 200,
  });
}

export const GET = handle;
export const POST = handle;
