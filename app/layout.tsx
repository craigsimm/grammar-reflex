import type { Metadata } from "next";
import { Geist } from "next/font/google";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "Grammar Reflex", template: "%s · Grammar Reflex" },
  description: "Private, collection-based Japanese phrase recall practice.",
  openGraph: { title: "Grammar Reflex", description: "Make useful Japanese phrases automatic.", type: "website", images: ["/og.png"] },
  twitter: { card: "summary_large_image", title: "Grammar Reflex", description: "Make useful Japanese phrases automatic.", images: ["/og.png"] },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en" suppressHydrationWarning><body className={`${geistSans.variable} antialiased`}>{children}</body></html>;
}
