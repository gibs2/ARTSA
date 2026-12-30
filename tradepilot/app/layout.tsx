import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "TradePilot — Telegram Auto-Trading Bot",
  description:
    "Your own automated trading co-pilot on Telegram. Paper-trade first with virtual money, hard risk limits, encrypted keys and a one-tap kill switch. Crypto and synthetic indices.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col bg-zinc-950 text-zinc-100">{children}</body>
    </html>
  );
}
