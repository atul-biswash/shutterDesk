import { Suspense } from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { BRAND_NAME } from "@/lib/brand";
import { SignInForm } from "./SignInForm";

export const dynamic = "force-dynamic";

function SignInFormSkeleton() {
  return (
    <Card className="border-border shadow-card-hover">
      <CardContent className="p-8 flex items-center justify-center min-h-[420px]">
        <Loader2 className="w-5 h-5 text-brand animate-spin" strokeWidth={1.75} />
      </CardContent>
    </Card>
  );
}

export default function SignInPage() {
  return (
    <div className="space-y-6 animate-fade-in">
      <Suspense fallback={<SignInFormSkeleton />}>
        <SignInForm />
      </Suspense>

      <p className="text-center text-xs font-sans text-text-secondary">
        Running a photography team?{" "}
        <Link href="/auth/signup" className="text-brand hover:underline">
          Create your studio
        </Link>
      </p>

      <p className="text-center text-[11px] font-sans text-text-muted">
        By signing in, you agree to {BRAND_NAME}&apos;s terms of service.
      </p>
    </div>
  );
}
