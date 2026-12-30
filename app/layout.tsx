import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { AppShell } from "@/components/AppShell";
import "./globals.css";

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "https://everywidth.starterdev.com";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "Everywidth — See your site at every width",
    template: "%s · Everywidth",
  },
  description:
    "Free responsive preview across phones, tablets, laptops and desktops. Account optional, nothing gated.",
  applicationName: "Everywidth",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icon.svg" },
  openGraph: {
    type: "website",
    siteName: "Everywidth",
    title: "Everywidth — See your site at every width",
    description:
      "Preview any website across phone, tablet, laptop and desktop viewports side by side. Free, no account, nothing gated.",
    url: "/",
  },
  twitter: {
    card: "summary",
    title: "Everywidth — See your site at every width",
    description: "Free responsive preview across every viewport width. Account optional, nothing gated.",
  },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#6d28d9",
};

const structuredData = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: "Everywidth",
  applicationCategory: "DeveloperApplication",
  operatingSystem: "Web",
  description:
    "Preview any website across phone, tablet, laptop and desktop viewports side by side.",
  offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }}
        />
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
