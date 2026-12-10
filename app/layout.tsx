import type { Metadata } from "next";
import { DM_Sans, DM_Serif_Display } from "next/font/google";
import "./globals.css";
import { getSession } from "@/lib/session";
import { SessionProvider } from "@/components/providers/SessionProvider";
import { Shell } from "@/components/layout/Shell";

const sans = DM_Sans({
  subsets: ["latin"],
  style: ["normal", "italic"],
  variable: "--font-sans",
  display: "swap",
});

const serif = DM_Serif_Display({
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
  variable: "--font-serif",
  display: "swap",
});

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
    <html lang="en" className={`${sans.variable} ${serif.variable}`}>
      <body>
        <SessionProvider session={session}>
          <Shell>{children}</Shell>
        </SessionProvider>
      </body>
    </html>
  );
}
