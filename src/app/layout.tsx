import type { Metadata, Viewport } from "next";
import { Host_Grotesk, JetBrains_Mono, Space_Mono } from "next/font/google";
import "./globals.css";

const spaceMono = Space_Mono({
  subsets: ["latin"],
  weight: ["400", "700"],
  variable: "--font-display",
  display: "swap",
});

const hostGrotesk = Host_Grotesk({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-sans",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "PrintDrop — Print it. Don't leave it.",
  description:
    "Encrypted one-time print bridge designed for cyber cafes and print shops. Your document is meant to be printed, not stored on someone else's computer.",
  openGraph: {
    title: "PrintDrop — Print it. Don't leave it.",
    description:
      "Create encrypted, temporary links for confidential printing without leaving a conventional download behind.",
    type: "website",
    siteName: "PrintDrop",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#05070E",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${spaceMono.variable} ${hostGrotesk.variable} ${jetbrainsMono.variable} scroll-smooth`}
    >
      <body className="min-h-screen overflow-x-hidden bg-[#F4F1EA] font-sans text-[#05070E] antialiased selection:bg-[#D3E2B9] selection:text-[#05070E]">
        {children}
      </body>
    </html>
  );
}
