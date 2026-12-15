import { formatBDTWithDecimals } from "@/lib/currency";
import { formatDateLong } from "@/lib/constants";
import { BRAND_NAME } from "@/lib/brand";

const RESEND_ENDPOINT = "https://api.resend.com/emails";
const DEFAULT_FROM_ADDRESS = "onboarding@resend.dev";
const REQUEST_TIMEOUT_MS = 8000;

export type InvoiceEmailData = {
  invoiceId: string;
  clientName: string;
  clientEmail: string;
  eventTitle: string;
  eventDate: Date;
  eventLocation: string;
  items: Array<{
    description: string;
    quantity: number;
    price: number;
    total: number;
  }>;
  grandTotal: number;
  notes: string | null;
  studio: {
    name: string;
    email: string | null;
    phone: string | null;
    tagline: string | null;
  };
};

export type EmailResult =
  | { sent: true }
  | { sent: false; reason: "not_configured" | "failed"; detail?: string };

const escapeHtml = (value: string): string =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const buildInvoiceHtml = (data: InvoiceEmailData): string => {
  const subtotal = data.items.reduce((sum, i) => sum + i.total, 0);
  const tax = Math.round((data.grandTotal - subtotal) * 100) / 100;
  const reference = data.invoiceId.slice(0, 12).toUpperCase();

  const rows = data.items
    .map(
      (i) => `<tr>
        <td style="padding:10px 0;border-bottom:1px solid #e7e2d8;font-size:14px;color:#1a1a1a;">${escapeHtml(i.description)}</td>
        <td style="padding:10px 0;border-bottom:1px solid #e7e2d8;font-size:14px;color:#6b665c;text-align:center;">${i.quantity}</td>
        <td style="padding:10px 0;border-bottom:1px solid #e7e2d8;font-size:14px;color:#6b665c;text-align:right;">${formatBDTWithDecimals(i.price)}</td>
        <td style="padding:10px 0;border-bottom:1px solid #e7e2d8;font-size:14px;color:#1a1a1a;text-align:right;">${formatBDTWithDecimals(i.total)}</td>
      </tr>`
    )
    .join("");

  const taxRow =
    tax > 0.01
      ? `<tr><td colspan="3" style="padding:6px 0;text-align:right;font-size:13px;color:#6b665c;">Tax</td><td style="padding:6px 0;text-align:right;font-size:13px;color:#6b665c;">${formatBDTWithDecimals(tax)}</td></tr>`
      : "";

  const studioName = escapeHtml(data.studio.name);
  const tagline = escapeHtml(data.studio.tagline || "Photography Studio");
  const contact = [data.studio.email, data.studio.phone]
    .filter((v): v is string => !!v)
    .map(escapeHtml)
    .join(" · ");
  const contactLine = contact
    ? `Questions? Reply to this email or contact ${contact}.`
    : "Questions? Reply to this email.";

  const notes = data.notes
    ? `<p style="margin:24px 0 0;font-size:12px;color:#6b665c;line-height:1.6;white-space:pre-line;">${escapeHtml(data.notes)}</p>`
    : "";

  return `<!doctype html>
<html>
  <body style="margin:0;padding:24px;background:#f6f3ec;font-family:Helvetica,Arial,sans-serif;">
    <div style="max-width:600px;margin:0 auto;background:#ffffff;padding:32px;border:1px solid #e7e2d8;">
      <p style="margin:0;font-size:11px;letter-spacing:0.25em;text-transform:uppercase;color:#9a9486;">${studioName} · ${tagline}</p>
      <h1 style="margin:12px 0 4px;font-size:26px;color:#1a1a1a;">Invoice ${escapeHtml(reference)}</h1>
      <p style="margin:0 0 24px;font-size:14px;color:#6b665c;">Hello ${escapeHtml(data.clientName)}, thank you for choosing ${studioName}. Here is your invoice.</p>
      <p style="margin:0;font-size:14px;color:#1a1a1a;"><strong>${escapeHtml(data.eventTitle)}</strong></p>
      <p style="margin:4px 0 24px;font-size:13px;color:#6b665c;">${escapeHtml(formatDateLong(data.eventDate))} · ${escapeHtml(data.eventLocation)}</p>
      <table style="width:100%;border-collapse:collapse;">
        <thead>
          <tr>
            <th style="text-align:left;padding-bottom:8px;border-bottom:2px solid #1a1a1a;font-size:10px;letter-spacing:0.15em;text-transform:uppercase;">Description</th>
            <th style="text-align:center;padding-bottom:8px;border-bottom:2px solid #1a1a1a;font-size:10px;letter-spacing:0.15em;text-transform:uppercase;">Qty</th>
            <th style="text-align:right;padding-bottom:8px;border-bottom:2px solid #1a1a1a;font-size:10px;letter-spacing:0.15em;text-transform:uppercase;">Price</th>
            <th style="text-align:right;padding-bottom:8px;border-bottom:2px solid #1a1a1a;font-size:10px;letter-spacing:0.15em;text-transform:uppercase;">Total</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
        <tfoot>
          <tr><td colspan="3" style="padding:12px 0 6px;text-align:right;font-size:13px;color:#6b665c;">Subtotal</td><td style="padding:12px 0 6px;text-align:right;font-size:13px;color:#6b665c;">${formatBDTWithDecimals(subtotal)}</td></tr>
          ${taxRow}
          <tr><td colspan="3" style="padding:10px 0;text-align:right;font-size:16px;color:#1a1a1a;border-top:2px solid #1a1a1a;"><strong>Total due</strong></td><td style="padding:10px 0;text-align:right;font-size:16px;color:#1a1a1a;border-top:2px solid #1a1a1a;"><strong>${formatBDTWithDecimals(data.grandTotal)}</strong></td></tr>
        </tfoot>
      </table>
      ${notes}
      <p style="margin:32px 0 0;font-size:12px;color:#9a9486;">${contactLine}</p>
    </div>
  </body>
</html>`;
};

const senderAddress = (): string => {
  const configured = process.env.RESEND_FROM_ADDRESS?.trim();
  if (!configured) return DEFAULT_FROM_ADDRESS;
  const match = configured.match(/<([^>]+)>/);
  return (match ? match[1] : configured).trim();
};

const fromAddress = (studioName: string): string => {
  const displayName = studioName.replace(/["<>\r\n]/g, "").trim() || BRAND_NAME;
  return `"${displayName} via ${BRAND_NAME}" <${senderAddress()}>`;
};

export async function sendInvoiceNotificationEmail(
  data: InvoiceEmailData
): Promise<EmailResult> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    return { sent: false, reason: "not_configured" };
  }

  try {
    const response = await fetch(RESEND_ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromAddress(data.studio.name),
        to: [data.clientEmail],
        ...(data.studio.email ? { reply_to: data.studio.email } : {}),
        subject: `Invoice ${data.invoiceId.slice(0, 12).toUpperCase()} from ${data.studio.name}`,
        html: buildInvoiceHtml(data),
      }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      console.error("Resend rejected invoice email", response.status, detail);
      return { sent: false, reason: "failed", detail: `HTTP ${response.status}` };
    }

    return { sent: true };
  } catch (error) {
    console.error("Invoice email failed", error);
    return {
      sent: false,
      reason: "failed",
      detail: error instanceof Error ? error.message : "Unknown error",
    };
  }
}
