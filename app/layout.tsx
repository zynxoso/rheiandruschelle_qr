import type { Metadata, Viewport } from "next";
import "@fontsource/cormorant-garamond/latin-400.css";
import "@fontsource/cormorant-garamond/latin-400-italic.css";
import "@fontsource/cormorant-garamond/latin-500-italic.css";
import "@fontsource/manrope/latin-400.css";
import "@fontsource/manrope/latin-600.css";
import { formatDate, gardenColors, wedding } from "@/lib/brand";
import "./globals.css";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: gardenColors.background,
};

export const metadata: Metadata = {
  title: `${wedding.name} — Wedding Album`,
  description: `${wedding.theme.tagline} Share your photos from ${wedding.name}’s wedding on ${formatDate(wedding.event_date)}.`,
  icons: { icon: "/favicon.svg" },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://ocyyiceylxrmuezpfkyl.supabase.co" crossOrigin="anonymous" />
        <link
          rel="preload"
          as="image"
          href="/images/meadow-sm.avif"
          type="image/avif"
          media="(max-width: 700px)"
          fetchPriority="high"
        />
        <link
          rel="preload"
          as="image"
          href="/images/meadow-lg.avif"
          type="image/avif"
          media="(min-width: 701px)"
          fetchPriority="high"
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
