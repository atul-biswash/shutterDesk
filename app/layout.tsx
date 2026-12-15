import type { Metadata, Viewport } from "next";
import { Fraunces, Instrument_Sans } from "next/font/google";
import "./globals.css";
import { getSession } from "@/lib/session";
import { SessionProvider } from "@/components/providers/SessionProvider";
import { Shell } from "@/components/layout/Shell";
import { BRAND_DESCRIPTION, BRAND_NAME } from "@/lib/brand";
import { themeScript } from "@/lib/theme";

const sans = Instrument_Sans({
  subsets: ["latin"],
  style: ["normal", "italic"],
  variable: "--font-sans",
  display: "swap",
});

const serif = Fraunces({
  subsets: ["latin"],
  style: ["normal", "italic"],
  axes: ["opsz"],
  variable: "--font-serif",
  display: "swap",
});

export const metadata: Metadata = {
  title: `${BRAND_NAME} — Studio management for photographers`,
  description: BRAND_DESCRIPTION,
  applicationName: BRAND_NAME,
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F6F4F0" },
    { media: "(prefers-color-scheme: dark)", color: "#0F0D13" },
  ],
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getSession();

  return (
    <html
      lang="en"
      className={`${sans.variable} ${serif.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <SessionProvider session={session}>
          <Shell>{children}</Shell>
        </SessionProvider>
      </body>
    </html>
  );
}
