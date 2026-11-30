import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";

// Private site: no indexing, following, caching or previews (robots.txt and the
// X-Robots-Tag header in next.config.ts say the same).
export const metadata: Metadata = {
  title: "Cartridge",
  description: "A pocket handheld for my own Game Boy, Game Boy Color and Game Boy Advance ROMs.",
  robots: {
    index: false,
    follow: false,
    nocache: true,
    googleBot: { index: false, follow: false, noimageindex: true, nosnippet: true },
  },
  icons: {
    icon: [{ url: "/favicon.svg", type: "image/svg+xml" }],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180" }],
  },
  appleWebApp: { capable: true, title: "Cartridge", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  themeColor: "#111114",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
