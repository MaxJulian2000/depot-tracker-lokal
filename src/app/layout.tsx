import type { Metadata } from "next";
import type { ReactNode } from "react";

import { Navigation } from "@/components/navigation";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Depot-Tracker", template: "%s · Depot-Tracker" },
  description: "Depot-Tracker, der nur auf dem eigenen Rechner läuft",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="de">
      <body className="min-h-dvh">
        <Navigation />
        <main className="mx-auto w-full max-w-6xl px-4 pb-16 pt-6 sm:px-6">{children}</main>
        <footer className="mx-auto max-w-6xl px-4 pb-8 text-xs text-leise sm:px-6">Rechnung ohne Gewähr, keine Anlage- und keine Steuerberatung.</footer>
      </body>
    </html>
  );
}
