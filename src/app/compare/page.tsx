import type { Metadata } from "next";
import { CompareTable, RatioTable } from "@/components/compare-table";
import { DataErrorState } from "@/components/data-error-state";
import { PageHeading } from "@/components/page-heading";
import { getDataMode } from "@/lib/data-mode";
import { getPostgresPrintedTotal } from "@/lib/postgres-api";
import {
  getUiCrossEditionFlags,
  getUiEditions,
  getUiSourceCells,
  toPrintedTotals,
} from "@/lib/postgres-ui";
import type { PrintedTotals } from "@/lib/postgres-ui";
import type { Category, Measure } from "@/lib/types";

export const metadata: Metadata = { title: "Compare editions" };

export const dynamic = "force-dynamic";

const CATEGORIES: Category[] = ["AAY", "PHH", "TIDE_OVER", "TOTAL"];

function resolveMeasure(value: string | string[] | undefined): Measure {
  return value === "offtake" ? "offtake" : "allocation";
}

function resolveCategory(value: string | string[] | undefined, fallback: Category): Category {
  return typeof value === "string" && CATEGORIES.includes(value as Category)
    ? value as Category
    : fallback;
}

async function loadCompare(searchParams: Record<string, string | string[] | undefined>) {
  const editions = await getUiEditions();
  if (editions.length < 2) {
    throw new Error("At least two editions are required for a comparison view.");
  }
  const measure = resolveMeasure(searchParams.measure);
  const category = resolveCategory(searchParams.category, "TOTAL");
  const ratioCategory = resolveCategory(searchParams.ratioCategory, "TOTAL");
  const requestedRatioEdition = typeof searchParams.ratioEdition === "string"
    ? searchParams.ratioEdition
    : "";
  const ratioEdition = editions.includes(requestedRatioEdition)
    ? requestedRatioEdition
    : editions[editions.length - 1];

  const [cells, flags, printedTotals] = await Promise.all([
    getUiSourceCells({ windowType: "month", measures: ["allocation", "offtake"] }),
    getUiCrossEditionFlags(),
    Promise.all(editions.map(async (edition) => {
      const printed = await getPostgresPrintedTotal(edition, "month");
      const totals = printed ? toPrintedTotals(printed.values) : null;
      return [edition, totals] as const;
    })),
  ]);
  const totals: Record<string, PrintedTotals> = {};
  for (const [edition, values] of printedTotals) {
    if (values) totals[edition] = values;
  }
  return {
    editions,
    cells,
    flags,
    totals,
    measure,
    category,
    ratioEdition,
    ratioCategory,
    ratioCells: cells.filter((cell) => cell.edition === ratioEdition),
  };
}

export default async function ComparePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  let mode: ReturnType<typeof getDataMode>;
  try {
    mode = getDataMode();
  } catch (error) {
    return (
      <>
        <PageHeading
          eyebrow="Compare editions"
          title="Editions stay separate."
          description="This view could not read the configured dataset."
        />
        <DataErrorState error={error} />
      </>
    );
  }

  if (mode !== "postgres") {
    return (
      <>
        <PageHeading
          eyebrow="Compare editions"
          title="Editions stay separate."
          description="A multi-edition comparison is available only in database mode."
        />
        <div className="empty-state" role="status">
          <h2>No editions are loaded in this data mode</h2>
          <p>
            Start the application with <code>PDS_DATA_MODE=postgres</code> and the
            pinned editions to compare monthly allocation and offtake as published.
          </p>
        </div>
      </>
    );
  }

  let data: Awaited<ReturnType<typeof loadCompare>>;
  try {
    data = await loadCompare(await searchParams);
  } catch (error) {
    console.error("Compare page data load failed.", error);
    return (
      <>
        <PageHeading
          eyebrow="Compare editions"
          title="Editions stay separate."
          description="This view could not read the configured dataset."
        />
        <DataErrorState error={error} />
      </>
    );
  }

  return (
    <>
      <PageHeading
        eyebrow="Compare editions"
        title="Editions stay separate."
        description="Monthly allocation and offtake for one category, shown as published in each edition. Cells are not merged into a comparable series."
      />
      <p className="inline-warning" role="note">
        Distribution is not shown in this comparison. The State/UT Distribution
        measure is not operationally defined in the bulletin and does not
        reconcile across editions, so no distribution series or chart is
        presented.
      </p>
      <CompareTable
        editions={data.editions}
        cells={data.cells}
        flags={data.flags}
        totals={data.totals}
        measure={data.measure}
        category={data.category}
      />
      <div className="content-section">
        <RatioTable
          edition={data.ratioEdition}
          editions={data.editions}
          category={data.ratioCategory}
          cells={data.ratioCells}
          measure={data.measure}
        />
      </div>
    </>
  );
}
