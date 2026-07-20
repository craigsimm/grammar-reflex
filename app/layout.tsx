import type { Metadata } from "next";
import { Geist } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: {
    default: "Grammar Reflex",
    template: "%s · Grammar Reflex",
  },
  description: "Personalised Japanese grammar recall practice for real conversation.",
  openGraph: {
    title: "Grammar Reflex",
    description: "Turn the meaning in your head into Japanese you can use.",
    type: "website",
    images: ["/og.png"],
  },
  twitter: {
    card: "summary_large_image",
    title: "Grammar Reflex",
    description: "Turn the meaning in your head into Japanese you can use.",
    images: ["/og.png"],
  },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className={`${geistSans.variable} antialiased`}>{children}</body>
    </html>
  );
}
