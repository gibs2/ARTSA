import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "SupaAudit — Supabase RLS & Security Scanner",
  description:
    "Instant, read-only security scans for Supabase projects. Find RLS gaps, anonymous data leaks, exposed storage and risky policies in seconds. Your keys are never stored.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col bg-zinc-950 text-zinc-100">
        {children}
      </body>
    </html>
  );
}
