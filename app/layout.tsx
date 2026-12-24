import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "XENO AI — Intelligence, in motion.",
  description: "One intelligence. Every operation. Meet the AI-powered operating system for modern business.",
  applicationName: "XENO AI",
  icons: { icon: "/icon.svg" },
  openGraph: {
    title: "XENO AI — Intelligence, in motion.",
    description: "Your business. One intelligence.",
    type: "website"
  }
};

export const viewport: Viewport = {
  themeColor: "#05070B",
  colorScheme: "dark",
  width: "device-width",
  initialScale: 1
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}