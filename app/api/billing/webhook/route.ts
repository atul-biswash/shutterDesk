import { createHmac, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { Plan } from "@prisma/client";
import { applyBillingEvent } from "@/lib/billing/service";
import { statusForEvent, type BillingEvent } from "@/lib/billing/types";

export const runtime = "nodejs";

const SIGNATURE_HEADER = "x-shutterdesk-signature";

const isValidSignature = (body: string, signature: string, secret: string) => {
  const expected = createHmac("sha256", secret).update(body).digest("hex");
  const given = Buffer.from(signature, "hex");
  const wanted = Buffer.from(expected, "hex");
  return given.length === wanted.length && timingSafeEqual(given, wanted);
};

const optionalString = (value: unknown) =>
  typeof value === "string" && value.trim() !== "" ? value.trim() : undefined;

const parseEvent = (payload: unknown): BillingEvent | null => {
  if (!payload || typeof payload !== "object") return null;
  const data = payload as Record<string, unknown>;
  const type = data.type;
  if (typeof type !== "string" || !(type in statusForEvent)) return null;
  const plan = data.plan;
  if (plan !== undefined && !Object.values(Plan).includes(plan as Plan)) {
    return null;
  }
  return {
    type: type as BillingEvent["type"],
    organizationId: optionalString(data.organizationId),
    customerId: optionalString(data.customerId),
    subscriptionId: optionalString(data.subscriptionId),
    plan: plan as Plan | undefined,
    currentPeriodEnd: optionalString(data.currentPeriodEnd),
  };
};

export async function POST(request: Request) {
  const secret = process.env.BILLING_WEBHOOK_SECRET;
  if (!secret) {
    return NextResponse.json(
      { error: "Billing webhooks are not configured." },
      { status: 503 }
    );
  }

  const body = await request.text();
  const signature = request.headers.get(SIGNATURE_HEADER) ?? "";
  if (!/^[0-9a-f]+$/i.test(signature) || !isValidSignature(body, signature, secret)) {
    return NextResponse.json({ error: "Invalid signature." }, { status: 401 });
  }

  let payload: unknown;
  try {
    payload = JSON.parse(body);
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }

  const event = parseEvent(payload);
  if (!event) {
    return NextResponse.json({ error: "Unsupported event." }, { status: 400 });
  }

  const result = await applyBillingEvent(event);
  if (!result.applied) {
    return NextResponse.json({ error: "Studio not found." }, { status: 404 });
  }

  return NextResponse.json({ received: true });
}
