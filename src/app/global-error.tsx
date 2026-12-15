"use client";

import Link from "next/link";
import { useEffect } from "react";
import "./globals.css";

export default function GlobalError({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  useEffect(() => {
    console.error("Global application error.", error);
  }, [error]);

  return (
    <html lang="en">
      <body>
        <main className="global-error-shell">
          <section className="status-panel global-error-panel" role="alert">
            <div>
              <p className="eyebrow">Application error</p>
              <h2>PDS Insight could not start this view.</h2>
              <p>
                The application shell failed to render. Retry the request or
                review the server configuration.
              </p>
            </div>
            <div className="error-actions">
              <button className="button button-dark" type="button" onClick={() => retry()}>
                Try again
              </button>
              <Link className="button button-ghost-dark" href="/">
                Return to overview
              </Link>
            </div>
          </section>
        </main>
      </body>
    </html>
  );
}
