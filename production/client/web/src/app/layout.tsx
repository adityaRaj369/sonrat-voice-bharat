import type { Metadata, Viewport } from "next";
import "./globals.css";
import { AppProviders } from "@/components/providers/app-providers";
import PwaRegistrar from "@/components/providers/pwa-registrar";

export const metadata: Metadata = {
  title: "Sonrat",
  description: "Multi-tenant AI voice sales and support control plane",
  icons: {
    icon: "/sonrat-logo.png",
    shortcut: "/sonrat-logo.png",
    apple: "/sonrat-logo.png",
  },
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Sonrat",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  interactiveWidget: "resizes-content",
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#010409" },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark" data-theme="dark">
      <body>
        <AppProviders>{children}</AppProviders>
        <PwaRegistrar />
      </body>
    </html>
  );
}
