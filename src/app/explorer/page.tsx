import type { Metadata } from "next";
import { DataErrorState } from "@/components/data-error-state";
import { ExplorerTable } from "@/components/explorer-table";
import { PageHeading } from "@/components/page-heading";
import { StateExplorer } from "@/components/state-explorer";
import { getDemoObservations, observationsToRows } from "@/lib/demo-data";
import { getDataMode } from "@/lib/data-mode";
import { getLocalReviewDataset } from "@/lib/local-review-data";
import { getPostgresApiPeriods, getPostgresPrintedTotal } from "@/lib/postgres-api";
import { getUiEditions, getUiSourceCells, toPrintedTotals } from "@/lib/postgres-ui";
import type { WindowType } from "@/lib/types";

export const metadata: Metadata = { title: "State / UT explorer" };

export const dynamic = "force-dynamic";

async function loadDemoOrLocalExplorer() {
  const mode = getDataMode();
  const localDataset = mode === "local-review" ? await getLocalReviewDataset() : null;
  const rows = mode === "demo"
    ? observationsToRows(getDemoObservations())
    : localDataset?.rows ?? [];
  return { mode, rows };
}

async function loadPostgresExplorer(searchParams: Record<string, string | string[] | undefined>) {
  const editions = await getUiEditions();
  if (editions.length === 0) {
    throw new Error("No editions with observations are available.");
  }
  const requestedEdition = typeof searchParams.edition === "string" ? searchParams.edition : "";
  const edition = editions.includes(requestedEdition)
    ? requestedEdition
    : editions[editions.length - 1];
  const requestedWindow = typeof searchParams.window === "string" ? searchParams.window : "";
  const windowType: WindowType = requestedWindow === "cumulative" ? "cumulative" : "month";

  const [cells, printedTotal, periods] = await Promise.all([
    getUiSourceCells({ edition, windowType }),
    getPostgresPrintedTotal(edition, windowType),
    getPostgresApiPeriods(),
  ]);
  if (cells.length === 0) {
    throw new Error(`No observations are available for ${edition}.`);
  }
  const totals = printedTotal ? toPrintedTotals(printedTotal.values) : null;
  if (!totals) {
    throw new Error(`The printed total for ${edition} is unavailable.`);
  }
  const period = periods.periods.find((value) => value.edition === edition);
  const window = period?.windows.find((value) => value.type === windowType);

  return {
    edition,
    windowType,
    cells,
    totals,
    editions,
    unit: printedTotal?.unit ?? "thousand tons",
    printedPage: window?.printedPage ?? printedTotal?.printedPage ?? 15,
    pdfPage: window?.pdfPage ?? printedTotal?.pdfPage ?? 18,
  };
}

function ExplorerError({ error }: { error: unknown }) {
  return (
    <>
      <PageHeading
        eyebrow="State / UT explorer"
        title="Inspect source values, not rankings."
        description="This view could not read the configured dataset."
      />
      <DataErrorState error={error} />
    </>
  );
}

function PostgresExplorer({
  data,
}: {
  data: Awaited<ReturnType<typeof loadPostgresExplorer>>;
}) {
  return (
    <>
      <PageHeading
        eyebrow="State / UT explorer"
        title="Inspect source values, not rankings."
        description="Filter by edition, window, measure, and category. Values stay in the bulletin's original unit and are never combined across editions or windows."
      />
      <ExplorerTable {...data} />
    </>
  );
}

function DemoExplorer({
  data,
}: {
  data: Awaited<ReturnType<typeof loadDemoOrLocalExplorer>>;
}) {
  const { mode, rows } = data;
  return (
    <>
      <PageHeading
        eyebrow="State / UT explorer"
        title="Inspect source values, not rankings."
        description={mode === "demo"
          ? "Search the limited source excerpt and switch between measures. Values remain in the bulletin's original unit."
          : "Search all extracted State/UT rows locally. Values remain unvalidated and in the bulletin's original unit."}
      />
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
  );
}

export default async function ExplorerPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  let mode: ReturnType<typeof getDataMode>;
  try {
    mode = getDataMode();
  } catch (error) {
    console.error("Explorer page data mode failed.", error);
    return <ExplorerError error={error} />;
  }

  if (mode === "postgres") {
    let data: Awaited<ReturnType<typeof loadPostgresExplorer>>;
    try {
      data = await loadPostgresExplorer(await searchParams);
    } catch (error) {
      console.error("Explorer page data load failed.", error);
      return <ExplorerError error={error} />;
    }
    return <PostgresExplorer data={data} />;
  }

  let data: Awaited<ReturnType<typeof loadDemoOrLocalExplorer>>;
  try {
    data = await loadDemoOrLocalExplorer();
  } catch (error) {
    console.error("Explorer page data load failed.", error);
    return <ExplorerError error={error} />;
  }
  return <DemoExplorer data={data} />;
}
