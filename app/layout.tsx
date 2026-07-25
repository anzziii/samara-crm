import type { Metadata, Viewport } from "next";
import { Fraunces, Inter } from "next/font/google";
import { PwaRegister } from "@/components/PwaRegister";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});

const fraunces = Fraunces({
  variable: "--font-fraunces",
  subsets: ["latin"],
  display: "swap",
});

const siteUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "Samara CRM",
    template: "%s · Samara CRM",
  },
  description: "Booking, availability, payments and resort operations for Samara Resort.",
  applicationName: "Samara CRM",
  manifest: "/brand/code/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Samara",
  },
  icons: {
    icon: [
      { url: "/brand/favicons/favicon.ico", sizes: "any" },
      { url: "/brand/favicons/favicon-32x32.png", sizes: "32x32", type: "image/png" },
      { url: "/brand/favicons/favicon-16x16.png", sizes: "16x16", type: "image/png" },
    ],
    apple: "/brand/app-icons/apple-touch-icon.png",
  },
  openGraph: {
    title: "Samara CRM",
    description: "Warm hospitality. Clean operations.",
    type: "website",
    siteName: "Samara CRM",
    images: [{ url: "/og.png", width: 1200, height: 630, alt: "Samara CRM · Warm hospitality, clean operations" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Samara CRM",
    description: "Warm hospitality. Clean operations.",
    images: ["/og.png"],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#173F2F",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className={`${inter.variable} ${fraunces.variable}`}><PwaRegister />{children}</body>
    </html>
  );
}
