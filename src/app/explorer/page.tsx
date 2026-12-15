import type { Metadata } from "next";
import { DataErrorState } from "@/components/data-error-state";
import { PageHeading } from "@/components/page-heading";
import { StateExplorer } from "@/components/state-explorer";
import { getDemoObservations, observationsToRows } from "@/lib/demo-data";
import { getDataMode } from "@/lib/data-mode";
import { getLocalReviewDataset } from "@/lib/local-review-data";

export const metadata: Metadata = { title: "State / UT explorer" };

export const dynamic = "force-dynamic";

async function loadExplorerData() {
  try {
    const mode = getDataMode();
    const localDataset = mode === "local-review" ? await getLocalReviewDataset() : null;
    const rows = mode === "demo"
      ? observationsToRows(getDemoObservations())
      : localDataset?.rows ?? [];
    return { ok: true as const, data: { mode, rows } };
  } catch (error) {
    console.error("Explorer page data load failed.", error);
    return { ok: false as const, error };
  }
}

export default async function ExplorerPage() {
  const result = await loadExplorerData();

  if (!result.ok) {
    return (
      <>
        <PageHeading
          eyebrow="State / UT explorer"
          title="Inspect source values, not rankings."
          description="This view could not read the configured dataset."
        />
        <DataErrorState error={result.error} />
      </>
    );
  }

  const { mode, rows } = result.data;

  return (
    <>
      <PageHeading
        eyebrow="State / UT explorer"
        title="Inspect source values, not rankings."
        description={mode !== "postgres"
          ? mode === "demo"
            ? "Search the limited source excerpt and switch between measures. Values remain in the bulletin's original unit."
            : "Search all extracted State/UT rows locally. Values remain unvalidated and in the bulletin's original unit."
          : "The current table is limited to the May 2026 demo excerpt; database records are not combined across periods here."}
      />
      {mode !== "postgres" ? (
        <>
          {mode === "demo" ? (
            <div className="notice-card">
              <strong>Coverage warning</strong>
              <p>
                The excerpt contains three of the source table&apos;s 36 State/UT rows.
                It cannot support national totals, rankings, or regional conclusions.
              </p>
            </div>
          ) : (
            <div className="notice-card">
              <strong>Local review only</strong>
              <p>
                All 36 source rows are extracted, but values have not been
                independently rekeyed. The reporting period conflicts, the
                Distribution definition is unresolved, and reuse permission is
                unverified. Do not treat this view as validated analysis.
              </p>
            </div>
          )}
          <StateExplorer rows={rows} />
        </>
      ) : (
        <div className="empty-state" role="status">
          <h2>Period-aware database exploration is not available</h2>
          <p>
            Database observations remain accessible through the
            {" "}<a href="/api/v1/observations">validated observations API</a>.
            Use the exact reporting-period and source-edition filters to avoid
            mixing different source versions.
          </p>
        </div>
      )}
    </>
  );
}
