import type { Metadata } from "next";
import { Montserrat } from "next/font/google";

import { PwaInstallPrompt } from "@/components/pwa-install-prompt";
import { WebVitals } from "@/components/web-vitals";
import { absoluteSiteUrl } from "@/lib/site";
import "./globals.css";

// The only web font. `latin-ext` carries ă, ș and ț. Keep `weight`: without it
// the whole range is declared and normal text turns lighter than the approved look.
const montserrat = Montserrat({
  variable: "--font-montserrat",
  subsets: ["latin", "latin-ext"],
  weight: ["600", "700"],
});

export const metadata: Metadata = {
  metadataBase: new URL(absoluteSiteUrl("/")),
  title: "Consiliul Școlar al Elevilor CNEAB",
  description: "Consiliul Școlar al Elevilor - Colegiul Național Economic „Andrei Bârseanu” Brașov",
  alternates: { canonical: "/" },
  manifest: "/pwa/manifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Consiliul Școlar al Elevilor CNEAB",
  },
  openGraph: {
    siteName: "Consiliul Școlar al Elevilor CNEAB",
    locale: "ro_RO",
    type: "website",
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="ro"
      data-theme="light"
      className={`${montserrat.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <body className="min-h-full flex flex-col">
        <PwaInstallPrompt />
        <WebVitals />
        {children}
      </body>
    </html>
  );
}
