"use client";

import Link from "next/link";
import { useEffect } from "react";

export default function ErrorBoundary({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  useEffect(() => {
    console.error("Route error boundary caught an error.", error);
  }, [error]);

  return (
    <>
      <div className="page-heading">
        <p className="eyebrow">Something went wrong</p>
        <h1>This view could not be loaded.</h1>
        <p className="page-description">
          An unexpected error interrupted the page. Your data configuration was
          not changed.
        </p>
      </div>
      <section className="status-panel" role="alert">
        <div>
          <p className="eyebrow">Page error</p>
          <h2>The page failed to render</h2>
          <p>
            Retry the request. If the problem continues, review the server logs
            and data configuration.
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
    </>
  );
}
