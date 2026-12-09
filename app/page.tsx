import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";

export default async function RootPage() {
  const session = await getSession();

  if (!session) {
    redirect("/auth/signin");
  }

  if (session.user.role === "PHOTOGRAPHER") {
    redirect("/photographer");
  }

  redirect("/admin");
}
