"use client";

import { useState, useTransition } from "react";
import { CheckCircle2, Loader2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogTrigger,
  DialogBody,
  DialogFooter,
  DialogClose,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { paymentMethods } from "@/lib/constants";
import { formatBDTWithDecimals } from "@/lib/currency";
import { recordClientPayment } from "@/lib/actions";

export function MarkPaidButton({
  invoiceId,
  balance,
}: {
  invoiceId: string;
  balance: number;
}) {
  const [open, setOpen] = useState(false);
  const [method, setMethod] = useState("");
  const [date, setDate] = useState(() => new Date().toISOString().split("T")[0]);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await recordClientPayment({
        invoiceId,
        date,
        amount: balance,
        method,
      });
      if (result.ok) {
        setOpen(false);
      } else {
        setError(result.error);
      }
    });
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) setError(null);
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <CheckCircle2 className="w-4 h-4" strokeWidth={2} />
          Mark as Paid
        </Button>
      </DialogTrigger>
      <DialogContent>
        <form onSubmit={handleSubmit}>
          <DialogHeader>
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-md bg-green-profit-subtle border border-green-profit/30 flex items-center justify-center shrink-0 mt-0.5">
                <CheckCircle2
                  className="w-4 h-4 text-green-profit"
                  strokeWidth={1.75}
                />
              </div>
              <div>
                <DialogTitle>Mark Invoice as Paid</DialogTitle>
                <DialogDescription className="mt-1.5">
                  Records a payment for the outstanding balance of{" "}
                  <span className="font-medium text-text-primary">
                    {formatBDTWithDecimals(balance)}
                  </span>{" "}
                  so your finances stay in sync.
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <DialogBody className="space-y-4">
            {error && (
              <div className="px-3 py-2.5 rounded-md bg-red-expense-subtle border border-red-expense/30 text-xs font-sans text-red-expense leading-relaxed">
                {error}
              </div>
            )}
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="mark-paid-date">Payment Date</Label>
                <Input
                  id="mark-paid-date"
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="[color-scheme:dark]"
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="mark-paid-method">Payment Method</Label>
                <Select value={method} onValueChange={setMethod} required>
                  <SelectTrigger id="mark-paid-method">
                    <SelectValue placeholder="Select method…" />
                  </SelectTrigger>
                  <SelectContent>
                    {paymentMethods.map((m) => (
                      <SelectItem key={m} value={m}>
                        {m}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </DialogBody>

          <DialogFooter>
            <DialogClose asChild>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={isPending}
              >
                Cancel
              </Button>
            </DialogClose>
            <Button type="submit" size="sm" disabled={isPending || !method}>
              {isPending ? (
                <Loader2 className="w-4 h-4 animate-spin" strokeWidth={2} />
              ) : (
                <CheckCircle2 className="w-4 h-4" strokeWidth={2} />
              )}
              {isPending ? "Recording…" : "Mark as Paid"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
