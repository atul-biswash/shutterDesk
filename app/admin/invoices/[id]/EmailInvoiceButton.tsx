"use client";

import { useState, useTransition } from "react";
import { CheckCircle2, Loader2, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { sendInvoiceEmail } from "@/lib/actions";

export function EmailInvoiceButton({
  invoiceId,
  clientEmail,
}: {
  invoiceId: string;
  clientEmail: string | null;
}) {
  const [isPending, startTransition] = useTransition();
  const [message, setMessage] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);

  const handleClick = () => {
    setMessage(null);
    startTransition(async () => {
      const result = await sendInvoiceEmail(invoiceId);
      setMessage(
        result.ok
          ? { kind: "success", text: `Sent to ${clientEmail}` }
          : { kind: "error", text: result.error }
      );
    });
  };

  return (
    <div className="flex items-center gap-2">
      {message && (
        <span
          className={
            message.kind === "success"
              ? "text-[11px] font-sans text-green-profit"
              : "text-[11px] font-sans text-red-expense max-w-[220px] text-right"
          }
        >
          {message.text}
        </span>
      )}
      <Button
        variant="outline"
        size="sm"
        onClick={handleClick}
        disabled={isPending || !clientEmail}
        title={clientEmail ? undefined : "No client email on this invoice"}
      >
        {isPending ? (
          <Loader2 className="w-4 h-4 animate-spin" strokeWidth={2} />
        ) : message?.kind === "success" ? (
          <CheckCircle2 className="w-4 h-4" strokeWidth={2} />
        ) : (
          <Send className="w-4 h-4" strokeWidth={2} />
        )}
        {isPending ? "Sending…" : "Email"}
      </Button>
    </div>
  );
}
