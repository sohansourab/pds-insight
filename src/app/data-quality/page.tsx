import type { Metadata } from "next";
import { DataErrorState } from "@/components/data-error-state";
import { PageHeading } from "@/components/page-heading";
import { demoDataset } from "@/lib/demo-data";
import { getDataMode } from "@/lib/data-mode";
import { getLocalReviewDataset } from "@/lib/local-review-data";
import { getDatasetSummary } from "@/lib/repository";

export const metadata: Metadata = { title: "Data quality" };

export const dynamic = "force-dynamic";

async function loadDataQualityData() {
  try {
    const mode = getDataMode();
    const summary = await getDatasetSummary();
    const localDataset = mode === "local-review" ? await getLocalReviewDataset() : null;
    return { ok: true as const, data: { mode, summary, localDataset } };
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

  const { mode, summary, localDataset } = result.data;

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
              extracted only; no distribution rate or leakage inference is made.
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

      {mode === "demo" ? (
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
            It is not treated as household receipt or a leakage indicator.
          </p>
        </article>
        <article className="quality-card">
          <span className="quality-state">Partial excerpt</span>
          <h2>{demoDataset.source.extractedStateRows} of {demoDataset.source.stateRowsInSource} rows included</h2>
          <p>
            These selected records are for UI and pipeline testing only. No
            national total, completeness rate, or ranking is inferred.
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
      ) : (
        <section className="panel">
          <div className="section-heading">
            <div>
              <p className="eyebrow">Database records</p>
              <h2>{summary.observationCount} observations across {summary.stateCount} geographies</h2>
            </div>
            <span className="status-chip status-chip-warning">Completeness unverified</span>
          </div>
          <p>
            The database read path includes validated and provisional records.
            Period coverage, source revisions, and validation issues are not yet
            summarized by this page; do not interpret these counts as complete.
          </p>
        </section>
      )}

      {mode === "demo" ? (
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
      ) : (
        <section className="panel provenance-panel">
          <p className="eyebrow">Provenance status</p>
          <h2>Source-version detail is not yet displayed in this view</h2>
          <p>
            Database-mode observations retain source URLs, edition labels, page
            references, revision status, and validation status through the API.
            This page does not certify publication completeness or reuse rights.
          </p>
        </section>
      )}
    </>
  );
}
