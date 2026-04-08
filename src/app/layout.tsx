import type { Metadata } from "next";

import localFont from "next/font/local";
import { AppShell } from "@/components/AppShell";

import "./globals.css";

const futuraSite = localFont({
  src: "./fonts/futura-ef-demi-bold.otf",
  display: "swap",
  variable: "--font-futura-site",
});

const comingSoonGhost = localFont({
  src: "./fonts/coming-soon-regular.ttf",
  display: "swap",
  variable: "--font-coming-soon-ghost",
});

export const metadata: Metadata = {
  title: "Lumina",
  description: "A local-first language learning workspace with a warm, premium reading experience.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`h-full ${futuraSite.variable} ${comingSoonGhost.variable}`}
    >
      <body
        className={`${futuraSite.className} min-h-full bg-[#f3f0e3] text-[#3a3a3a] antialiased selection:bg-[#d8eadf] selection:text-[#1a1a1a]`}
      >
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
