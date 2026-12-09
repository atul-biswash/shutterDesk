import type { Metadata } from "next";
import "./globals.css";
import { getSession } from "@/lib/session";
import { SessionProvider } from "@/components/providers/SessionProvider";
import { Shell } from "@/components/layout/Shell";

export const metadata: Metadata = {
  title: "ShutterDesk — Studio Management",
  description: "Photography studio management platform",
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getSession();

  return (
    <html lang="en">
      <body>
        <SessionProvider session={session}>
          <Shell>{children}</Shell>
        </SessionProvider>
      </body>
    </html>
  );
}
