import Link from "next/link";
import type { ReactNode } from "react";
import { getDataMode, type DataMode } from "@/lib/data-mode";

function navigationFor(mode: DataMode | null) {
  return [
    { href: "/", label: "Overview" },
    { href: "/explorer", label: "Explorer" },
    ...(mode === "postgres" ? [{ href: "/compare", label: "Compare editions" }] : []),
    ...(mode !== "postgres" ? [{ href: "/trends", label: "Trends" }] : []),
    { href: "/data-quality", label: "Data quality" },
    { href: "/methodology", label: "Methodology" },
  ];
}

function resolveDataMode(): DataMode | null {
  try {
    return getDataMode();
  } catch {
    return null;
  }
}

export function AppShell({ children }: { children: ReactNode }) {
  const mode = resolveDataMode();
  const navigation = navigationFor(mode);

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
              : mode === "postgres"
                ? "Database read mode"
                : "Data configuration issue"}</span>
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
                : mode === "postgres"
                  ? "Database mode"
                  : "Configuration error"}</span>
            <p>{mode === "demo"
              ? "Unverified definitions and periods are never silently normalized."
              : mode === "local-review"
                ? "Source values are not independently rekeyed; exports and observation API reads are disabled."
                : mode === "postgres"
                  ? "Database records are filtered by validation status; comparability still requires review."
                  : "PDS_DATA_MODE is not usable in this environment. Data views show a configuration error until it is corrected."}</p>
          </div>
        </aside>
        <main className="main-content" id="main-content">
          <div className="demo-banner" role="note">
            <span className="demo-banner-label">
              {mode === "demo"
                ? "DEMO EXTRACT"
                : mode === "local-review"
                  ? "LOCAL REVIEW ONLY"
                  : mode === "postgres"
                    ? "DATABASE MODE"
                    : "CONFIGURATION ERROR"}
            </span>
            <span>{mode === "demo"
              ? "Three source rows only. Not a complete or production dataset."
              : mode === "local-review"
                ? "Development-only extraction; values need manual review. Not for redistribution."
                : mode === "postgres"
                  ? "Database-backed reads are enabled; source comparability and completeness remain unverified."
                  : "The configured data mode is unavailable. Check PDS_DATA_MODE and restart the server."}</span>
          </div>
          {children}
          <footer className="site-footer">
            <span>
              Source: DFPD Foodgrains Bulletin, May–September 2026 editions.
              Reuse permission requested from DFPD; export disabled.
            </span>
            <a href="https://dfpd.gov.in/WriteReadData/FoodBulletinUploadDocuments/8e362a0a-a5b9-45e1-9956-131f4a9c8755_Foodgrains%20Bulletin%20For%20May,%202026.pdf">
              May 2026 DFPD source bulletin
            </a>
          </footer>
        </main>
      </div>
    </div>
  );
}
