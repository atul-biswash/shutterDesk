import { BRAND_NAME } from "@/lib/brand";
import { SignUpForm } from "./SignUpForm";

export const dynamic = "force-dynamic";

export default function SignUpPage() {
  return (
    <div className="space-y-6 animate-fade-in py-4">
      <SignUpForm />

      <p className="text-center text-[11px] font-sans text-text-muted">
        By creating a studio, you agree to {BRAND_NAME}&apos;s terms of service.
      </p>
    </div>
  );
}
