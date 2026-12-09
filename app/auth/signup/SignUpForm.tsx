"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import {
  AlertCircle,
  Building2,
  Loader2,
  Lock,
  Mail,
  Phone,
  Sparkles,
  User,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { registerStudio } from "@/lib/onboarding";
import { TRIAL_LENGTH_DAYS } from "@/lib/subscription";

const emptyForm = {
  studioName: "",
  studioPhone: "",
  adminName: "",
  adminEmail: "",
  password: "",
  confirmPassword: "",
};

export function SignUpForm() {
  const router = useRouter();
  const [form, setForm] = useState(emptyForm);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const update =
    (field: keyof typeof emptyForm) =>
    (e: React.ChangeEvent<HTMLInputElement>) =>
      setForm((prev) => ({ ...prev, [field]: e.target.value }));

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (form.password !== form.confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    startTransition(async () => {
      const result = await registerStudio({
        studioName: form.studioName,
        studioPhone: form.studioPhone,
        adminName: form.adminName,
        adminEmail: form.adminEmail,
        password: form.password,
      });

      if (!result.ok) {
        setError(result.error);
        return;
      }

      const signedIn = await signIn("credentials", {
        email: form.adminEmail,
        password: form.password,
        redirect: false,
      });

      if (!signedIn || signedIn.error) {
        router.push("/auth/signin");
        return;
      }

      router.push("/settings?welcome=1");
      router.refresh();
    });
  };

  return (
    <Card className="border-border shadow-card-hover">
      <CardContent className="p-8 space-y-6">
        <div className="space-y-1 text-center">
          <h2 className="font-serif text-xl text-text-primary leading-tight">
            Create your studio
          </h2>
          <p className="text-xs font-sans text-text-secondary">
            Start a free {TRIAL_LENGTH_DAYS}-day trial. No card required.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div className="flex items-start gap-2 px-3 py-2.5 rounded-md bg-red-expense-subtle border border-red-expense/30 text-red-expense">
              <AlertCircle
                className="w-3.5 h-3.5 shrink-0 mt-0.5"
                strokeWidth={2}
              />
              <p className="text-xs font-sans leading-relaxed">{error}</p>
            </div>
          )}

          <p className="text-[10px] font-sans uppercase tracking-widest text-text-muted">
            Studio
          </p>

          <div className="space-y-2">
            <Label htmlFor="studio-name">Studio Name</Label>
            <div className="relative">
              <Building2 className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-text-muted pointer-events-none" />
              <Input
                id="studio-name"
                placeholder="Golden Hour Photography"
                value={form.studioName}
                onChange={update("studioName")}
                required
                maxLength={120}
                disabled={isPending}
                className="pl-9"
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="studio-phone">Studio Phone</Label>
            <div className="relative">
              <Phone className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-text-muted pointer-events-none" />
              <Input
                id="studio-phone"
                type="tel"
                placeholder="+880 1XXX XXXXXX"
                value={form.studioPhone}
                onChange={update("studioPhone")}
                maxLength={40}
                disabled={isPending}
                className="pl-9"
              />
            </div>
          </div>

          <p className="text-[10px] font-sans uppercase tracking-widest text-text-muted pt-2">
            Your admin account
          </p>

          <div className="space-y-2">
            <Label htmlFor="admin-name">Full Name</Label>
            <div className="relative">
              <User className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-text-muted pointer-events-none" />
              <Input
                id="admin-name"
                autoComplete="name"
                placeholder="Your name"
                value={form.adminName}
                onChange={update("adminName")}
                required
                maxLength={120}
                disabled={isPending}
                className="pl-9"
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="admin-email">Email Address</Label>
            <div className="relative">
              <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-text-muted pointer-events-none" />
              <Input
                id="admin-email"
                type="email"
                autoComplete="email"
                placeholder="you@yourstudio.com"
                value={form.adminEmail}
                onChange={update("adminEmail")}
                required
                disabled={isPending}
                className="pl-9"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label htmlFor="admin-password">Password</Label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-text-muted pointer-events-none" />
                <Input
                  id="admin-password"
                  type="password"
                  autoComplete="new-password"
                  placeholder="8+ characters"
                  value={form.password}
                  onChange={update("password")}
                  required
                  minLength={8}
                  maxLength={72}
                  disabled={isPending}
                  className="pl-9"
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="admin-password-confirm">Confirm</Label>
              <Input
                id="admin-password-confirm"
                type="password"
                autoComplete="new-password"
                placeholder="Repeat"
                value={form.confirmPassword}
                onChange={update("confirmPassword")}
                required
                minLength={8}
                maxLength={72}
                disabled={isPending}
              />
            </div>
          </div>

          <Button
            type="submit"
            className="w-full"
            size="lg"
            disabled={isPending}
          >
            {isPending ? (
              <Loader2 className="w-4 h-4 animate-spin" strokeWidth={2} />
            ) : (
              <Sparkles className="w-4 h-4" strokeWidth={2} />
            )}
            {isPending ? "Creating your studio…" : "Start free trial"}
          </Button>
        </form>

        <p className="text-center text-xs font-sans text-text-secondary">
          Already have an account?{" "}
          <Link href="/auth/signin" className="text-amber hover:underline">
            Sign in
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}
