import type { Metadata } from "next";
import { Geist, Geist_Mono, Montserrat } from "next/font/google";

import { PwaInstallPrompt } from "@/components/pwa-install-prompt";
import { WebVitals } from "@/components/web-vitals";
import { absoluteSiteUrl } from "@/lib/site";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const montserrat = Montserrat({
  variable: "--font-montserrat",
  subsets: ["latin", "latin-ext"],
  weight: ["600", "700", "900"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  metadataBase: new URL(absoluteSiteUrl("/")),
  title: "Consiliul Elevilor CNEAB",
  description: "Consiliul Școlar al Elevilor - Colegiul Național Economic „Andrei Bârseanu” Brașov",
  alternates: { canonical: "/" },
  manifest: "/pwa/manifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Consiliul Elevilor CNEAB",
  },
  openGraph: {
    siteName: "Consiliul Elevilor CNEAB",
    locale: "ro_RO",
    type: "website",
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="ro"
      data-theme="light"
      className={`${geistSans.variable} ${geistMono.variable} ${montserrat.variable} h-full antialiased`}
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
