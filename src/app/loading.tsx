export default function Loading() {
  return (
    <div className="loading-state" aria-busy="true" aria-live="polite">
      <span className="sr-only">Loading page content…</span>
      <div className="loading-heading" aria-hidden="true">
        <span className="skeleton skeleton-line skeleton-line-sm" />
        <span className="skeleton skeleton-line skeleton-line-lg" />
        <span className="skeleton skeleton-line skeleton-line-md" />
      </div>
      <div className="loading-grid" aria-hidden="true">
        <span className="skeleton loading-card" />
        <span className="skeleton loading-card" />
        <span className="skeleton loading-card" />
        <span className="skeleton loading-card" />
      </div>
      <span className="skeleton loading-panel" aria-hidden="true" />
    </div>
  );
}
