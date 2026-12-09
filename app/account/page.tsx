import { redirect } from "next/navigation";
import { Header } from "@/components/layout/Header";
import { getSession } from "@/lib/session";
import { ChangePasswordForm } from "./ChangePasswordForm";

export default async function AccountPage() {
  const session = await getSession();
  if (!session?.user) redirect("/auth/signin");

  return (
    <div className="flex flex-col min-h-screen">
      <Header
        title="Account Settings"
        subtitle="Manage your sign-in details"
      />

      <div className="flex-1 p-6 space-y-5">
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
      </div>
    </div>
  );
}
