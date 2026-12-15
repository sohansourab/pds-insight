import type { Metadata } from "next";
import { DataErrorState } from "@/components/data-error-state";
import { EmptyTrend } from "@/components/empty-trend";
import { PageHeading } from "@/components/page-heading";
import { ReportedHistoryChart } from "@/components/reported-history-chart";
import { getDataMode } from "@/lib/data-mode";
import { getLocalReviewDataset } from "@/lib/local-review-data";

export const metadata: Metadata = { title: "Trends" };

export const dynamic = "force-dynamic";

async function loadTrendsData() {
  try {
    const mode = getDataMode();
    const dataset = mode === "local-review" ? await getLocalReviewDataset() : null;
    return { ok: true as const, data: { mode, dataset } };
  } catch (error) {
    console.error("Trends page data load failed.", error);
    return { ok: false as const, error };
  }
}

export default async function TrendsPage() {
  const result = await loadTrendsData();

  if (!result.ok) {
    return (
      <>
        <PageHeading
          eyebrow="Historical analysis"
          title="Trends are intentionally unavailable."
          description="The interface will not turn a single disputed edition into a time series."
        />
        <DataErrorState error={result.error} />
      </>
    );
  }

  const { mode, dataset } = result.data;

  if (mode === "local-review" && dataset) {
    const summary = dataset.reportedAnnualSummary;
    return (
      <>
        <PageHeading
          eyebrow="Local source review"
          title="Previous figures, with period caveats."
          description="The May 2026 bulletin prints earlier-year all-scheme allocation and offtake totals. This display preserves those values; it does not establish a comparable historical series."
        />
        <section className="panel">
          <div className="section-heading">
            <div>
              <p className="eyebrow">Source-reported history</p>
              <h2>Allocation and offtake Grand Totals</h2>
            </div>
            <span className="status-chip status-chip-warning">Comparability unverified</span>
          </div>
          <p className="inline-warning" role="note">
            These are source-reported figures, not a validated trend. The English,
            Hindi, and contents-page year ranges conflict. Later rows carry source
            markers; the printed footnote specifies different 2025-26 offtake
            cutoffs for TPDS and OWS, while full coverage for all rows is not
            established. No growth rate or offtake-to-allocation ratio is derived.
          </p>
          <ReportedHistoryChart summary={summary} />
          <p className="table-footnote">
            {summary.title}. The table covers multiple scheme groups, not NFSA
            alone. Source markers are reproduced in the table above.
          </p>
          <p className="source-line">
            <a href={dataset.source.url} target="_blank" rel="noreferrer">
              Open the official DFPD bulletin
            </a>
            {" "}· printed page {summary.printedPage} / PDF page {summary.pdfPage}
          </p>
        </section>
        <div className="two-column">
          <article className="notice-card">
            <strong>Not a cross-edition history</strong>
            <p>
              All rows come from one May 2026 bulletin. Earlier monthly editions
              and a field-verified machine-readable resource have not been
              established.
            </p>
          </article>
          <article className="notice-card">
            <strong>Local review only</strong>
            <p>
              Numeric values have not been independently rekeyed. This view is
              development-only and must not be used as evidence of cause,
              performance, fraud, or food leakage.
            </p>
          </article>
        </div>
      </>
    );
  }

  return (
    <>
      <PageHeading
        eyebrow="Historical analysis"
        title="Trends are intentionally unavailable."
        description="The interface will not turn a single disputed edition into a time series."
      />
      <section className="panel">
        <div className="section-heading">
          <div>
            <p className="eyebrow">Comparable periods</p>
            <h2>Allocation and offtake history</h2>
          </div>
          <span className="status-chip status-chip-warning">Blocked</span>
        </div>
        <EmptyTrend points={[]} />
      </section>
      <div className="two-column">
        <article className="notice-card">
          <strong>Why no chart?</strong>
          <p>
            No comparable time series is verified. The May 2026 bulletin does
            print earlier-year all-scheme totals, but its year ranges conflict
            and later rows have unresolved coverage annotations.
          </p>
        </article>
        <article className="notice-card">
          <strong>Local source-history chart</strong>
          <p>
            To inspect the bulletin&apos;s source-reported totals without treating
            them as a comparable trend, run the extraction and start the app in
            local-review mode as described in the README.
          </p>
        </article>
        <article className="notice-card">
          <strong>What would verify a true trend?</strong>
          <p>
            Versioned earlier bulletins or an authorized machine-readable
            series, with confirmed reporting periods and revision history.
          </p>
        </article>
      </div>
    </>
  );
}
