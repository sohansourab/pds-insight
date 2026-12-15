import Link from "next/link";
import { DataErrorState } from "@/components/data-error-state";
import { PageHeading } from "@/components/page-heading";
import { StateExplorer } from "@/components/state-explorer";
import { demoDataset, getDemoObservations, observationsToRows } from "@/lib/demo-data";
import { getDataMode } from "@/lib/data-mode";
import { getLocalReviewDataset } from "@/lib/local-review-data";
import { getDatasetSummary } from "@/lib/repository";

export const dynamic = "force-dynamic";

async function loadOverviewData() {
  try {
    const mode = getDataMode();
    const summary = await getDatasetSummary();
    const localDataset = mode === "local-review" ? await getLocalReviewDataset() : null;
    const rows = mode === "demo"
      ? observationsToRows(getDemoObservations())
      : localDataset?.rows ?? [];
    return { ok: true as const, data: { mode, summary, localDataset, rows } };
  } catch (error) {
    console.error("Overview page data load failed.", error);
    return { ok: false as const, error };
  }
}

export default async function OverviewPage() {
  const result = await loadOverviewData();

  if (!result.ok) {
    return (
      <>
        <PageHeading
          eyebrow="Evidence-first analytics"
          title="Public distribution, clearly reported."
          description="Inspect official source values while keeping unresolved definitions, periods, and validation status visible."
        />
        <DataErrorState error={result.error} />
      </>
    );
  }

  const { mode, summary, localDataset, rows } = result.data;

  return (
    <>
      <PageHeading
        eyebrow="Evidence-first analytics"
        title="Public distribution, clearly reported."
        description="Inspect official source values while keeping unresolved definitions, periods, and validation status visible."
      />

      <section className="status-panel">
        <div>
          <p className="eyebrow">Current source status</p>
          <h2>One bulletin inspected · historical comparability blocked</h2>
          <p>
            The May 2026 DFPD bulletin is retrievable. Its year labels conflict,
            and the State/UT Distribution definition is unresolved.
          </p>
        </div>
        <Link className="button button-dark" href="/data-quality">
          Review data limitations
        </Link>
      </section>

      <div className="stat-grid" aria-label="Dataset status">
        <article className="stat-card">
          <span className="stat-label">Application mode</span>
          <strong>{summary.mode === "demo"
            ? "Demo extract"
            : summary.mode === "local-review"
              ? "Local review"
              : "Database"}</strong>
          <small>{summary.observationCount} records included in this mode</small>
        </article>
        <article className="stat-card">
          <span className="stat-label">Included State / UT rows</span>
          <strong>{summary.stateCount}</strong>
          <small>{mode === "local-review"
            ? "Source rows extracted; manual review remains required"
            : "Geographies represented; completeness is not established"}</small>
        </article>
        <article className="stat-card">
          <span className="stat-label">Comparable periods</span>
          <strong>Not established</strong>
          <small>Fiscal-year labels require DFPD clarification</small>
        </article>
        <article className="stat-card">
          <span className="stat-label">Distribution definition</span>
          <strong>Unresolved</strong>
          <small>No derived distribution metric is shown</small>
        </article>
      </div>

      <section className="content-section">
        <div className="section-heading">
          <div>
            <p className="eyebrow">Source excerpt</p>
            <h2>State / UT quantities as printed</h2>
          </div>
          {mode !== "postgres" && (
            <span className="period-chip">{mode === "demo"
              ? "May 2026 · period label disputed"
              : "Local extraction · manual review required"}</span>
          )}
        </div>
        {mode !== "postgres" ? (
          <>
            {mode === "local-review" && (
              <p className="inline-warning" role="note">
                Local-only extraction; values have not been independently rekeyed.
                Review against the official PDF. No trend, ranking, or distribution
                rate is inferred, and reuse permission is unverified.
              </p>
            )}
            <StateExplorer rows={rows} />
            <p className="source-line">
              {localDataset?.source.title ?? demoDataset.source.title} · printed page{" "}
              {localDataset?.source.printedPage ?? demoDataset.source.printedPage}
              {" / "}PDF page {localDataset?.source.pdfPage ?? demoDataset.source.pdfPage} ·{" "}
              <a
                href={localDataset?.source.url ?? demoDataset.source.url}
                target="_blank"
                rel="noreferrer"
              >
                official DFPD PDF
              </a>
            </p>
          </>
        ) : (
          <div className="empty-state" role="status">
            <h2>Database observations need period-aware exploration</h2>
            <p>
              The current table is limited to the May 2026 demo excerpt. Database
              observations are available through the validated API, but the
              interface will not combine periods or source versions in one table.
            </p>
          </div>
        )}
      </section>
    </>
  );
}
