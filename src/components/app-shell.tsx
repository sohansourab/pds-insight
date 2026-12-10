import Link from "next/link";
import type { ReactNode } from "react";
import { getDataMode } from "@/lib/data-mode";

const navigation = [
  { href: "/", label: "Overview" },
  { href: "/explorer", label: "State / UT explorer" },
  { href: "/trends", label: "Trends" },
  { href: "/data-quality", label: "Data quality" },
  { href: "/methodology", label: "Methodology" },
];

export function AppShell({ children }: { children: ReactNode }) {
  const mode = getDataMode();

  return (
    <div className="app-frame">
      <a className="skip-link" href="#main-content">Skip to content</a>
      <header className="topbar">
        <Link className="brand" href="/" aria-label="PDS Insight home">
          <span className="brand-mark" aria-hidden="true">P</span>
          <span>
            <strong>PDS Insight</strong>
            <small>India foodgrain analytics</small>
          </span>
        </Link>
        <div className="topbar-status">
          <span className="status-dot" aria-hidden="true" />
          <span>{mode === "demo"
            ? "Source evidence in review"
            : mode === "local-review"
              ? "Local-only data review"
              : "Database read mode"}</span>
        </div>
      </header>
      <div className="page-layout">
        <aside className="sidebar">
          <p className="nav-heading">Workspace</p>
          <nav aria-label="Main navigation">
            {navigation.map((item) => (
              <Link className="nav-link" href={item.href} key={item.href}>
                {item.label}
              </Link>
            ))}
          </nav>
          <div className="sidebar-note">
            <span className="eyebrow">{mode === "demo"
              ? "Evidence first"
              : mode === "local-review"
                ? "Local review only"
                : "Database mode"}</span>
            <p>{mode === "demo"
              ? "Unverified definitions and periods are never silently normalized."
              : mode === "local-review"
                ? "Source values are not independently rekeyed; exports and observation API reads are disabled."
                : "Database records are filtered by validation status; comparability still requires review."}</p>
          </div>
        </aside>
        <main className="main-content" id="main-content">
          <div className="demo-banner" role="note">
            <span className="demo-banner-label">
              {mode === "demo"
                ? "DEMO EXTRACT"
                : mode === "local-review"
                  ? "LOCAL REVIEW ONLY"
                  : "DATABASE MODE"}
            </span>
            <span>{mode === "demo"
              ? "Three source rows only. Not a complete or production dataset."
              : mode === "local-review"
                ? "Development-only extraction; values need manual review. Not for redistribution."
                : "Database-backed reads are enabled; source comparability and completeness remain unverified."}</span>
          </div>
          {children}
          <footer className="site-footer">
            <span>PDS Insight · Phase 0 data evidence remains incomplete</span>
            <a href="https://dfpd.gov.in/WriteReadData/FoodBulletinUploadDocuments/8e362a0a-a5b9-45e1-9956-131f4a9c8755_Foodgrains%20Bulletin%20For%20May,%202026.pdf">
              May 2026 DFPD source bulletin
            </a>
          </footer>
        </main>
      </div>
    </div>
  );
}
