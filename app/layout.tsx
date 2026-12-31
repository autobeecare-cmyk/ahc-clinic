import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { Shell } from "@/components/Shell";
import "./globals.css";

const display = localFont({ src: "./fonts/gotu.woff2", variable: "--f-display", weight: "400" });
const text = localFont({ src: "./fonts/figtree.woff2", variable: "--f-text", weight: "300 900" });

export const metadata: Metadata = { title: "AHC clinic desk", robots: { index: false, follow: false } };
export const viewport: Viewport = { themeColor: "#1f4b36" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en-IN" className={`${display.variable} ${text.variable}`}><body><Shell>{children}</Shell></body></html>;
}
