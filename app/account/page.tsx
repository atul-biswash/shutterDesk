import { redirect } from "next/navigation";
import { Palette } from "lucide-react";
import { Header } from "@/components/layout/Header";
import { Card, CardContent } from "@/components/ui/card";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { getSession } from "@/lib/session";
import { ChangePasswordForm } from "./ChangePasswordForm";

export default async function AccountPage() {
  const session = await getSession();
  if (!session?.user) redirect("/auth/signin");

  return (
    <div className="flex flex-col min-h-screen">
      <Header
        title="Account Settings"
        subtitle="Manage your sign-in details and appearance"
      />

      <div className="flex-1 p-6 space-y-8">
        <section className="space-y-5">
          <div className="opacity-0 animate-fade-in">
            <h2 className="font-serif text-2xl text-text-primary">
              Change Password
            </h2>
            <p className="text-sm font-sans text-text-secondary mt-0.5">
              Signed in as {session.user.email}. After changing your password you
              will be signed out everywhere and asked to sign in again.
            </p>
          </div>

          <div className="opacity-0 animate-fade-in-delay-1 max-w-md">
            <ChangePasswordForm />
          </div>
        </section>

        <section className="space-y-5 opacity-0 animate-fade-in-delay-2">
          <div>
            <h2 className="font-serif text-2xl text-text-primary">Appearance</h2>
            <p className="text-sm font-sans text-text-secondary mt-0.5">
              Choose a light or dark theme, or follow your device. This is saved
              in this browser.
            </p>
          </div>

          <Card className="max-w-md">
            <CardContent className="p-5 space-y-4">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-md bg-brand-subtle border border-brand/20 flex items-center justify-center">
                  <Palette className="w-4 h-4 text-brand" strokeWidth={1.75} />
                </div>
                <div>
                  <p className="text-sm font-sans font-medium text-text-primary">Theme</p>
                  <p className="text-xs font-sans text-text-muted">
                    System matches your device setting.
                  </p>
                </div>
              </div>
              <ThemeToggle showLabels />
            </CardContent>
          </Card>
        </section>
      </div>
    </div>
  );
}
