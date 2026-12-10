import type { Metadata } from "next";
import type { ReactNode } from "react";
import { AppShell } from "@/components/app-shell";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "PDS Insight",
    template: "%s | PDS Insight",
  },
  description:
    "An evidence-first view of India's Public Distribution System foodgrain reporting.",
  icons: {
    icon: "/brand-mark.svg",
  },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
