import Link from "next/link";
import { DataErrorState } from "@/components/data-error-state";
import { PageHeading } from "@/components/page-heading";
import { StateExplorer } from "@/components/state-explorer";
import { demoDataset, getDemoObservations, observationsToRows } from "@/lib/demo-data";
import { getDataMode } from "@/lib/data-mode";
import { getLocalReviewDataset } from "@/lib/local-review-data";
import { getDatasetSummary } from "@/lib/repository";
import {
  getPostgresApiPeriods,
  getPostgresApiQuality,
  getPostgresApiSummary,
} from "@/lib/postgres-api";

export const dynamic = "force-dynamic";

type LoadResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: unknown };

async function safeLoad<T>(load: () => Promise<T>): Promise<LoadResult<T>> {
  try {
    return { ok: true, data: await load() };
  } catch (error) {
    return { ok: false, error };
  }
}

async function loadDemoOrLocalOverview() {
  const mode = getDataMode();
  const summary = await getDatasetSummary();
  const localDataset = mode === "local-review" ? await getLocalReviewDataset() : null;
  const rows = mode === "demo"
    ? observationsToRows(getDemoObservations())
    : localDataset?.rows ?? [];
  return { mode, summary, localDataset, rows };
}

async function loadPostgresOverview() {
  const [summary, periods, quality] = await Promise.all([
    getPostgresApiSummary(),
    getPostgresApiPeriods(),
    getPostgresApiQuality(),
  ]);
  let materialWithinEdition = 0;
  let crossEditionChecks = 0;
  let missingCells = 0;
  let roundingChecks = 0;
  for (const edition of quality.editions) {
    for (const count of edition.counts) {
      if (count.severity === "material" && count.category === "within_edition") {
        materialWithinEdition += count.count;
      }
      if (count.category === "cross_edition") crossEditionChecks += count.count;
      if (count.severity === "missing") missingCells += count.count;
      if (count.severity === "rounding") roundingChecks += count.count;
    }
  }
  return {
    summary,
    periods,
    quality,
    materialWithinEdition,
    crossEditionChecks,
    missingCells,
    roundingChecks,
  };
}

function PageError({ error, description }: { error: unknown; description: string }) {
  return (
    <>
      <PageHeading
        eyebrow="Evidence-first analytics"
        title="Public distribution, clearly reported."
        description={description}
      />
      <DataErrorState error={error} />
    </>
  );
}

function PostgresOverview({
  data,
}: {
  data: Awaited<ReturnType<typeof loadPostgresOverview>>;
}) {
  const {
    summary,
    periods,
    quality,
    materialWithinEdition,
    crossEditionChecks,
    missingCells,
    roundingChecks,
  } = data;
  const status = summary.observationCountsByStatus;
  return (
    <>
      <PageHeading
        eyebrow="Evidence-first analytics"
        title="Public distribution, clearly reported."
        description="Inspect DFPD bulletin values as published. Editions, windows, and measures stay separate, and every arithmetic difference remains visible."
      />

      <section className="status-panel">
        <div>
          <p className="eyebrow">Current source status</p>
          <h2>{summary.editionCount} editions ingested · distribution does not reconcile across editions</h2>
          <p>
            {periods.periods[0]?.edition}–{periods.periods[periods.periods.length - 1]?.edition}
            {" "}monthly and cumulative tables are imported. The distribution
            measure fails cross-edition reconciliation, so no distribution
            series is presented. October 2026 remains quarantined.
          </p>
        </div>
        <Link className="button button-dark" href="/data-quality">
          Review data limitations
        </Link>
      </section>

      <div className="stat-grid" aria-label="Dataset status">
        <article className="stat-card">
          <span className="stat-label">Editions ingested</span>
          <strong>{summary.editionCount}</strong>
          <small>Pinned PDF hashes; idempotent import</small>
        </article>
        <article className="stat-card">
          <span className="stat-label">Observations</span>
          <strong>{status.total.toLocaleString("en-IN")}</strong>
          <small>{status.validated.toLocaleString("en-IN")} validated · {status.provisional} provisional</small>
        </article>
        <article className="stat-card">
          <span className="stat-label">State / UT rows</span>
          <strong>{summary.states}</strong>
          <small>All rows published in the State/UT tables</small>
        </article>
        <article className="stat-card">
          <span className="stat-label">Distribution reconciliation</span>
          <strong>Does not reconcile</strong>
          <small>
            {quality.distributionFlag.mismatches} of {quality.distributionFlag.comparisons} comparisons differ
          </small>
        </article>
      </div>

      <section className="content-section">
        <div className="section-heading">
          <div>
            <p className="eyebrow">Source editions</p>
            <h2>Monthly and cumulative windows, kept separate</h2>
          </div>
          <span className="period-chip">Unit: thousand tons</span>
        </div>
        <div className="table-wrap">
          <table>
            <caption>
              Each edition is read independently. Windows are never combined.
            </caption>
            <thead>
              <tr>
                <th scope="col">Edition</th>
                <th scope="col">Windows</th>
                <th scope="col">Observations</th>
                <th scope="col">Pages</th>
                <th scope="col">Source PDF</th>
              </tr>
            </thead>
            <tbody>
              {periods.periods.map((period) => (
                <tr key={period.edition}>
                  <th scope="row">{period.edition}</th>
                  <td>
                    {period.windows.map((window) => (
                      <span key={window.type} className="status-chip status-chip-verified cell-flag">
                        {window.type === "month" ? "Monthly" : "Cumulative"}
                      </span>
                    ))}
                  </td>
                  <td className="numeric-cell">
                    {period.windows.reduce((sum, window) => sum + window.observationCount, 0)}
                  </td>
                  <td>
                    {period.windows.map((window) => (
                      <span key={window.type}>
                        {window.printedPage}/{window.pdfPage}
                        {window.type === "month" ? " · " : ""}
                      </span>
                    ))}
                  </td>
                  <td>
                    <a href={period.sourceUrl} target="_blank" rel="noreferrer">
                      Open DFPD PDF
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="table-footnote">
          Pages are printed page / PDF page. A dash in the explorer means the
          source did not report that cell; it is not zero.
        </p>
      </section>

      <div className="two-column">
        <article className="notice-card">
          <strong>Severity and status</strong>
          <p>
            Comparisons use integer thousandths with inclusive thresholds.
            Material within-edition differences and missing cells make an
            observation provisional; rounding differences do not. Cross-edition
            checks are status-neutral.
          </p>
        </article>
        <article className="notice-card">
          <strong>Checks recorded</strong>
          <p>
            {materialWithinEdition} material within-edition cases, {roundingChecks} rounding cases,{" "}
            {missingCells} missing cells, and {crossEditionChecks} cross-edition
            checks across the imported editions. Every value stays as printed.
          </p>
        </article>
        <article className="notice-card">
          <strong>Reuse permission not confirmed</strong>
          <p>
            Source attribution is shown in the footer. Exports are disabled
            until DFPD reuse terms are confirmed.
          </p>
        </article>
      </div>

      <section className="content-section">
        <div className="section-heading">
          <div>
            <p className="eyebrow">Continue</p>
            <h2>Explore by edition or compare published values</h2>
          </div>
        </div>
        <div className="error-actions">
          <Link className="button button-dark" href="/explorer">
            Open State / UT explorer
          </Link>
          <Link className="button button-ghost-dark" href="/compare">
            Compare editions
          </Link>
        </div>
      </section>
    </>
  );
}

function DemoOverview({
  data,
}: {
  data: Awaited<ReturnType<typeof loadDemoOrLocalOverview>>;
}) {
  const { mode, summary, localDataset, rows } = data;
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
          <strong>{summary.mode === "demo" ? "Demo extract" : "Local review"}</strong>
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
          <span className="period-chip">{mode === "demo"
            ? "May 2026 · period label disputed"
            : "Local extraction · manual review required"}</span>
        </div>
        {mode === "local-review" && (
          <p className="inline-warning" role="note">
            Local-only extraction; values have not been independently rekeyed.
            Review against the official PDF. No derived distribution rate is
            inferred, and reuse permission is unverified.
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
      </section>
    </>
  );
}

export default async function OverviewPage() {
  let mode: ReturnType<typeof getDataMode>;
  try {
    mode = getDataMode();
  } catch (error) {
    console.error("Overview page data load failed.", error);
    return (
      <PageError
        error={error}
        description="Inspect official source values while keeping unresolved definitions, periods, and validation status visible."
      />
    );
  }

  if (mode === "postgres") {
    const result = await safeLoad(loadPostgresOverview);
    if (!result.ok) {
      console.error("Overview page data load failed.", result.error);
      return (
        <PageError
          error={result.error}
          description="Inspect official source values while keeping unresolved definitions, periods, and validation status visible."
        />
      );
    }
    return <PostgresOverview data={result.data} />;
  }

  const result = await safeLoad(loadDemoOrLocalOverview);
  if (!result.ok) {
    console.error("Overview page data load failed.", result.error);
    return (
      <PageError
        error={result.error}
        description="Inspect official source values while keeping unresolved definitions, periods, and validation status visible."
      />
    );
  }
  return <DemoOverview data={result.data} />;
}
