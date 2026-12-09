"use client";

import { useState, useTransition } from "react";
import { signOut } from "next-auth/react";
import { AlertCircle, CheckCircle2, KeyRound, Loader2 } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { changePassword } from "@/lib/actions";

export function ChangePasswordForm() {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [isPending, startTransition] = useTransition();

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (newPassword !== confirmPassword) {
      setError("The new passwords do not match.");
      return;
    }

    startTransition(async () => {
      const result = await changePassword({ currentPassword, newPassword });
      if (result.ok) {
        setSuccess(true);
        setTimeout(() => {
          signOut({ callbackUrl: "/auth/signin", redirect: true });
        }, 1500);
      } else {
        setError(result.error);
      }
    });
  };

  const locked = isPending || success;

  return (
    <Card className="border-border">
      <CardContent className="p-6">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="flex items-start gap-3 pb-1">
            <div className="w-9 h-9 rounded-md bg-amber-subtle border border-amber/30 flex items-center justify-center shrink-0">
              <KeyRound className="w-4 h-4 text-amber" strokeWidth={1.75} />
            </div>
            <p className="text-xs font-sans text-text-muted leading-relaxed pt-1">
              Use at least 8 characters. A longer passphrase is stronger.
            </p>
          </div>

          {error && (
            <div className="flex items-start gap-2 px-3 py-2.5 rounded-md bg-red-expense-subtle border border-red-expense/30 text-red-expense">
              <AlertCircle
                className="w-3.5 h-3.5 shrink-0 mt-0.5"
                strokeWidth={2}
              />
              <p className="text-xs font-sans leading-relaxed">{error}</p>
            </div>
          )}

          {success && (
            <div className="flex items-start gap-2 px-3 py-2.5 rounded-md bg-green-profit-subtle border border-green-profit/30 text-green-profit">
              <CheckCircle2
                className="w-3.5 h-3.5 shrink-0 mt-0.5"
                strokeWidth={2}
              />
              <p className="text-xs font-sans leading-relaxed">
                Password updated. Signing you out…
              </p>
            </div>
          )}

          <div className="space-y-2">
            <Label htmlFor="current-password">Current Password</Label>
            <Input
              id="current-password"
              type="password"
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              required
              disabled={locked}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="new-password">New Password</Label>
            <Input
              id="new-password"
              type="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              required
              minLength={8}
              maxLength={72}
              disabled={locked}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="confirm-password">Confirm New Password</Label>
            <Input
              id="confirm-password"
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
              disabled={locked}
            />
          </div>

          <div className="flex justify-end pt-1">
            <Button type="submit" size="sm" disabled={locked}>
              {isPending ? (
                <Loader2 className="w-4 h-4 animate-spin" strokeWidth={2} />
              ) : success ? (
                <CheckCircle2 className="w-4 h-4" strokeWidth={2} />
              ) : (
                <KeyRound className="w-4 h-4" strokeWidth={2} />
              )}
              {isPending
                ? "Updating…"
                : success
                  ? "Updated"
                  : "Update Password"}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
