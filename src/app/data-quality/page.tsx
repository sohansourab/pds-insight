import type { Metadata } from "next";
import { DataErrorState } from "@/components/data-error-state";
import { PageHeading } from "@/components/page-heading";
import { demoDataset } from "@/lib/demo-data";
import { getDataMode } from "@/lib/data-mode";
import { getLocalReviewDataset } from "@/lib/local-review-data";
import { getDatasetSummary } from "@/lib/repository";
import {
  getPostgresApiPeriods,
  getPostgresApiQuality,
  getPostgresApiSummary,
} from "@/lib/postgres-api";
import type { QualityApi } from "@/lib/api-schemas";
import { getUiMissingCells } from "@/lib/postgres-ui";

export const metadata: Metadata = { title: "Data quality" };

export const dynamic = "force-dynamic";

function editionTotals(quality: QualityApi) {
  return quality.editions.map((edition) => {
    let materialWithin = 0;
    let rounding = 0;
    let informational = 0;
    let missing = 0;
    let crossEdition = 0;
    for (const count of edition.counts) {
      if (count.category === "cross_edition") crossEdition += count.count;
      if (count.severity === "material" && count.category === "within_edition") {
        materialWithin += count.count;
      }
      if (count.severity === "rounding") rounding += count.count;
      if (count.severity === "informational") informational += count.count;
      if (count.severity === "missing") missing += count.count;
    }
    return {
      edition: edition.edition,
      materialWithin,
      rounding,
      informational,
      missing,
      crossEdition,
      total: edition.issueCount,
    };
  });
}

function issueRows(quality: QualityApi, category: "within_edition" | "cross_edition") {
  return quality.materialIssues.filter((issue) => issue.category === category).slice(0, 25);
}

async function loadDataQualityData() {
  try {
    const mode = getDataMode();
    const summary = await getDatasetSummary();
    const localDataset = mode === "local-review" ? await getLocalReviewDataset() : null;
    const postgres = mode === "postgres"
      ? {
        apiSummary: await getPostgresApiSummary(),
        quality: await getPostgresApiQuality(),
        periods: await getPostgresApiPeriods(),
        missingCells: await getUiMissingCells(),
      }
      : null;
    return { ok: true as const, data: { mode, summary, localDataset, postgres } };
  } catch (error) {
    console.error("Data quality page data load failed.", error);
    return { ok: false as const, error };
  }
}

export default async function DataQualityPage() {
  const result = await loadDataQualityData();

  if (!result.ok) {
    return (
      <>
        <PageHeading
          eyebrow="Provenance and validation"
          title="Known gaps are part of the data."
          description="This page distinguishes what was inspected from what still needs confirmation."
        />
        <DataErrorState error={result.error} />
      </>
    );
  }

  const { mode, summary, localDataset, postgres } = result.data;

  if (mode === "postgres" && postgres) {
    const { apiSummary, quality, periods, missingCells } = postgres;
    const totals = editionTotals(quality);
    const materialWithin = issueRows(quality, "within_edition");
    const crossEdition = issueRows(quality, "cross_edition");
    const status = apiSummary.observationCountsByStatus;
    return (
      <>
        <PageHeading
          eyebrow="Provenance and validation"
          title="Known gaps are part of the data."
          description="Every check below preserves the source value. A difference is reported for review and is never used to adjust, exclude, or reinterpret a reported quantity."
        />

        <div className="stat-grid" aria-label="Validation status">
          <article className="stat-card">
            <span className="stat-label">Editions</span>
            <strong>{apiSummary.editionCount}</strong>
            <small>May–September 2026; October 2026 quarantined</small>
          </article>
          <article className="stat-card">
            <span className="stat-label">Validated</span>
            <strong>{status.validated.toLocaleString("en-IN")}</strong>
            <small>No material within-edition difference or missing cell</small>
          </article>
          <article className="stat-card">
            <span className="stat-label">Provisional</span>
            <strong>{status.provisional}</strong>
            <small>Material difference or missing cell recorded</small>
          </article>
          <article className="stat-card">
            <span className="stat-label">Quarantined</span>
            <strong>{status.quarantined}</strong>
            <small>Excluded from reads and not shown in views</small>
          </article>
        </div>

        <section className="panel quality-card-warning">
          <div className="section-heading">
            <div>
              <p className="eyebrow">Measure-level flag</p>
              <h2>Distribution does not reconcile across editions</h2>
            </div>
            <span className="status-chip status-chip-warning">
              {quality.distributionFlag.active ? "Flag active" : "No mismatch recorded"}
            </span>
          </div>
          <p>
            {quality.distributionFlag.message ?? "No cross-edition mismatch is recorded."}
            {" "}Across {quality.distributionFlag.comparisons} comparisons,{" "}
            {quality.distributionFlag.matches} match,{" "}
            {quality.distributionFlag.mismatches} differ, and{" "}
            {quality.distributionFlag.notComparable} are not comparable. This flag
            applies to the Distribution measure only; no distribution series is
            presented anywhere in the interface.
          </p>
        </section>

        <section className="panel provenance-panel">
          <div className="section-heading">
            <div>
              <p className="eyebrow">Checks by edition</p>
              <h2>Severity and category counts</h2>
            </div>
            <span className="period-chip">Integer thousandths, inclusive</span>
          </div>
          <div className="table-wrap">
            <table>
              <caption>
                Counts describe recorded checks only. Cross-edition checks are
                status-neutral at every severity.
              </caption>
              <thead>
                <tr>
                  <th scope="col">Edition</th>
                  <th scope="col">Material (within)</th>
                  <th scope="col">Rounding</th>
                  <th scope="col">Informational</th>
                  <th scope="col">Missing cells</th>
                  <th scope="col">Cross-edition</th>
                  <th scope="col">Recorded checks</th>
                </tr>
              </thead>
              <tbody>
                {totals.map((row) => (
                  <tr key={row.edition}>
                    <th scope="row">{row.edition}</th>
                    <td className="numeric-cell">{row.materialWithin}</td>
                    <td className="numeric-cell">{row.rounding}</td>
                    <td className="numeric-cell">{row.informational}</td>
                    <td className="numeric-cell">{row.missing}</td>
                    <td className="numeric-cell">{row.crossEdition}</td>
                    <td className="numeric-cell">{row.total}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="table-footnote">
            Thresholds: an aggregate-total difference at or below 0.0185 thousand
            tons is rounding; a row-component-total difference at or below 0.002 is
            rounding; a cross-edition difference at or below 0.0015 is rounding.
            A missing cell is recorded as missing, never as zero.
          </p>
        </section>

        <section className="panel provenance-panel">
          <div className="section-heading">
            <div>
              <p className="eyebrow">Within-edition material cases</p>
              <h2>Printed total versus component or State/UT sum</h2>
            </div>
            <span className="status-chip status-chip-warning">
              {quality.materialIssues.filter((issue) => issue.category === "within_edition").length} cases
            </span>
          </div>
          <p>
            These differences make the affected observation provisional. Values
            are not adjusted. Showing the first {materialWithin.length} cases.
          </p>
          <div className="table-wrap">
            <table>
              <caption>
                Difference is printed value minus computed component sum, in
                thousand tons. It is recorded for review only.
              </caption>
              <thead>
                <tr>
                  <th scope="col">Edition</th>
                  <th scope="col">State / UT</th>
                  <th scope="col">Window</th>
                  <th scope="col">Column</th>
                  <th scope="col">Printed</th>
                  <th scope="col">Computed</th>
                  <th scope="col">Difference</th>
                </tr>
              </thead>
              <tbody>
                {materialWithin.map((issue, index) => (
                  <tr key={`${issue.edition}-${issue.sourceRowNumber}-${issue.column}-${index}`}>
                    <th scope="row">{issue.edition}</th>
                    <td>{issue.stateLabel}</td>
                    <td>{issue.windowType === "month" ? "Monthly" : "Cumulative"}</td>
                    <td>{issue.column}</td>
                    <td className="numeric-cell">{issue.printedValue ?? "—"}</td>
                    <td className="numeric-cell">{issue.computedValue ?? "—"}</td>
                    <td className="numeric-cell">{issue.difference}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="panel provenance-panel">
          <div className="section-heading">
            <div>
              <p className="eyebrow">Cross-edition material cases</p>
              <h2>Monthly value versus the cumulative difference</h2>
            </div>
            <span className="status-chip status-chip-warning">
              {quality.crossEditionIssues.filter((issue) => issue.severityClass === "material").length} material
            </span>
          </div>
          <p>
            For every material case here: cumulative(N) minus cumulative(N-1) does
            not equal monthly(N). These checks are status-neutral; they do not change
            a stored value or the observation&apos;s status. Showing the first{" "}
            {crossEdition.length} cases.
          </p>
          <div className="table-wrap">
            <table>
              <caption>
                Difference is monthly value minus cumulative difference, in
                thousand tons.
              </caption>
              <thead>
                <tr>
                  <th scope="col">Edition</th>
                  <th scope="col">State / UT</th>
                  <th scope="col">Column</th>
                  <th scope="col">Monthly</th>
                  <th scope="col">Cumulative difference</th>
                  <th scope="col">Difference</th>
                </tr>
              </thead>
              <tbody>
                {crossEdition.map((issue, index) => (
                  <tr key={`${issue.edition}-${issue.sourceRowNumber}-${issue.column}-${index}`}>
                    <th scope="row">{issue.edition}</th>
                    <td>{issue.stateLabel}</td>
                    <td>{issue.column}</td>
                    <td className="numeric-cell">{issue.printedValue ?? "—"}</td>
                    <td className="numeric-cell">{issue.computedValue ?? "—"}</td>
                    <td className="numeric-cell">{issue.difference}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="table-footnote">
            Compare view marks the same cases with a badge. The badge is
            informational and does not imply that either printed value is wrong.
          </p>
        </section>

        <section className="panel provenance-panel">
          <div className="section-heading">
            <div>
              <p className="eyebrow">Missing cells</p>
              <h2>Not reported in source, not zero</h2>
            </div>
            <span className="status-chip status-chip-warning">
              {missingCells.length} cells
            </span>
          </div>
          <p>
            A missing cell makes the affected observation provisional. In the
            explorer, it is shown as an em dash with the tooltip
            “not reported in source”. It is never converted to zero.
          </p>
          <div className="table-wrap">
            <table>
              <caption>Each row is a single expected cell with no printed value.</caption>
              <thead>
                <tr>
                  <th scope="col">Edition</th>
                  <th scope="col">State / UT</th>
                  <th scope="col">Measure</th>
                  <th scope="col">Category</th>
                  <th scope="col">Window</th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {missingCells.map((cell) => (
                  <tr key={cell.id}>
                    <th scope="row">{cell.edition}</th>
                    <td>{cell.stateLabel}</td>
                    <td>{cell.measure}</td>
                    <td>{cell.category}</td>
                    <td>{cell.windowType === "month" ? "Monthly" : "Cumulative"}</td>
                    <td>Provisional · not reported in source</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="panel provenance-panel">
          <div className="section-heading">
            <div>
              <p className="eyebrow">Source provenance</p>
              <h2>Pinned editions and checksums</h2>
            </div>
            <span className="period-chip">Reuse permission requested</span>
          </div>
          <div className="table-wrap">
            <table>
              <caption>
                SHA-256 prefixes identify the retrieved PDF; exports remain disabled.
              </caption>
              <thead>
                <tr>
                  <th scope="col">Edition</th>
                  <th scope="col">SHA-256 prefix</th>
                  <th scope="col">Windows</th>
                  <th scope="col">Retrieved</th>
                  <th scope="col">Source</th>
                </tr>
              </thead>
              <tbody>
                {periods.periods.map((period) => (
                  <tr key={period.edition}>
                    <th scope="row">{period.edition}</th>
                    <td><code>{period.sha256Prefix}</code></td>
                    <td>
                      {period.windows.map((window) => (
                        <span key={window.type}>
                          {window.type === "month" ? "Monthly" : "Cumulative"}{" "}
                          (p.{window.printedPage}/{window.pdfPage}){" "}
                        </span>
                      ))}
                    </td>
                    <td>{period.retrievedAt.slice(0, 10)}</td>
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
            Checks are descriptive. A recorded difference is not evidence of
            intent or of any operational outcome.
          </p>
        </section>

        <section className="notice-card">
          <strong>Status rules in force</strong>
          <p>
            A material within-edition difference or a missing cell makes an
            observation provisional. Rounding differences do not. Cross-edition
            checks are neutral at every severity and are stored as category
            “cross_edition”. Export remains disabled pending reuse confirmation.
          </p>
        </section>
      </>
    );
  }

  if (mode === "local-review" && localDataset) {
    const dataset = localDataset;
    return (
      <>
        <PageHeading
          eyebrow="Local extraction provenance"
          title="Extracted is not the same as validated."
          description="This development-only view exposes source rows for manual comparison with the official PDF; it does not certify their values or comparability."
        />
        <div className="quality-grid">
          <article className="quality-card quality-card-warning">
            <span className="quality-state">Period conflict</span>
            <h2>Fiscal-year labels disagree</h2>
            <p>
              The table title says {dataset.source.tablePeriodLabel}; bulletin
              contents identify the tables as {dataset.source.contentsPeriodLabel}.
              No period is selected for analysis.
            </p>
          </article>
          <article className="quality-card quality-card-warning">
            <span className="quality-state">Definition unresolved</span>
            <h2>“Distribution” remains source-labelled</h2>
            <p>
              Its operational meaning is not established. Values are shown as
              extracted only; no distribution rate or downstream inference is made.
            </p>
          </article>
          <article className="quality-card">
            <span className="quality-state">Manual review required</span>
            <h2>{dataset.rows.length} rows structurally extracted</h2>
            <p>
              Printed numbering, ordered State/UT labels, and field counts match
              the inspected layout. Numeric values have not been independently
              rekeyed from the PDF.
            </p>
          </article>
          <article className="quality-card">
            <span className="quality-state">Reuse unverified</span>
            <h2>Local-only; no export</h2>
            <p>
              The staging file is ignored by Git. Public visibility is not
              permission to bulk extract or redistribute source content.
            </p>
          </article>
        </div>
        <section className="panel provenance-panel">
          <div className="section-heading">
            <div>
              <p className="eyebrow">Source provenance</p>
              <h2>{dataset.source.title}</h2>
            </div>
            <span className="status-chip status-chip-warning">Local review only</span>
          </div>
          <dl className="provenance-list">
            <div><dt>Official URL</dt><dd><a href={dataset.source.url} target="_blank" rel="noreferrer">Open DFPD PDF</a></dd></div>
            <div><dt>Retrieved</dt><dd>{dataset.source.retrievedOn}</dd></div>
            <div><dt>SHA-256</dt><dd><code>{dataset.source.sha256}</code></dd></div>
            <div><dt>PDF modification metadata</dt><dd>{dataset.source.pdfModifiedDate}; not a publication date</dd></div>
            <div><dt>Table location</dt><dd>Printed page {dataset.source.printedPage} / PDF page {dataset.source.pdfPage}</dd></div>
            <div><dt>Original unit</dt><dd>{dataset.source.unit}</dd></div>
            <div><dt>Table title period</dt><dd>{dataset.source.tablePeriodLabel}</dd></div>
            <div><dt>Contents period</dt><dd>{dataset.source.contentsPeriodLabel}</dd></div>
            <div><dt>Arithmetic checks</dt><dd>Descriptive only; source values are not changed and no tolerance is applied</dd></div>
            <div><dt>Publication date</dt><dd>Not verified</dd></div>
            <div><dt>Current mode</dt><dd>{summary.mode}; development-only and not for redistribution</dd></div>
          </dl>
        </section>
      </>
    );
  }

  return (
    <>
      <PageHeading
        eyebrow="Provenance and validation"
        title="Known gaps are part of the data."
        description="This page distinguishes what was inspected from what still needs confirmation."
      />

      <div className="quality-grid">
        <article className="quality-card quality-card-warning">
          <span className="quality-state">Period conflict</span>
          <h2>May 2026 fiscal-year labels disagree</h2>
          <p>
            Contents describe the State/UT tables as 2025-26; printed table
            pages title them 2026-27. No period is silently selected.
          </p>
        </article>
        <article className="quality-card quality-card-warning">
          <span className="quality-state">Definition unresolved</span>
          <h2>“Distribution” is source-labelled only</h2>
          <p>
            The bulletin does not define this State/UT measure operationally.
            It is not treated as household receipt or a downstream indicator.
          </p>
        </article>
        <article className="quality-card">
          <span className="quality-state">Partial excerpt</span>
          <h2>{demoDataset.source.extractedStateRows} of {demoDataset.source.stateRowsInSource} rows included</h2>
          <p>
            These selected records are for UI and pipeline testing only. No
            national total, completeness rate, or regional comparison is inferred.
          </p>
        </article>
        <article className="quality-card">
          <span className="quality-state">Reuse unverified</span>
          <h2>Exports are disabled</h2>
          <p>
            Public visibility is not a reuse licence. No export is enabled
            until applicable terms are confirmed.
          </p>
        </article>
      </div>

      <section className="panel provenance-panel">
        <div className="section-heading">
          <div>
            <p className="eyebrow">Source provenance</p>
            <h2>May 2026 bulletin excerpt</h2>
          </div>
          <span className="status-chip status-chip-demo">Demo only</span>
        </div>
        <dl className="provenance-list">
          <div><dt>Source</dt><dd>{demoDataset.source.title}</dd></div>
          <div><dt>Official URL</dt><dd><a href={demoDataset.source.url} target="_blank" rel="noreferrer">Open DFPD PDF</a></dd></div>
          <div><dt>Retrieved</dt><dd>{demoDataset.source.retrievedOn}</dd></div>
          <div><dt>SHA-256</dt><dd><code>{demoDataset.source.sha256}</code></dd></div>
          <div><dt>PDF modification metadata</dt><dd>{demoDataset.source.pdfModifiedDate}; not a publication date</dd></div>
          <div><dt>Table location</dt><dd>Printed page {demoDataset.source.printedPage} / PDF page {demoDataset.source.pdfPage}</dd></div>
          <div><dt>Original unit</dt><dd>{demoDataset.source.unit}</dd></div>
          <div><dt>Period label</dt><dd>{demoDataset.source.tablePeriodLabel}</dd></div>
          <div><dt>Competing contents label</dt><dd>{demoDataset.source.contentsPeriodLabel}</dd></div>
          <div><dt>Current mode</dt><dd>{summary.mode}; never a complete production dataset</dd></div>
        </dl>
      </section>
    </>
  );
}
