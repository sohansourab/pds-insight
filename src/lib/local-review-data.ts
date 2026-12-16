import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { DataSourceNotReadyError } from "@/lib/data-errors";

const expectedSha256 = "78d1826eb3443bfaf908f91b56f028ed3c6cef92abbf19761748c698086a4409";
const quantitySchema = z.string().regex(/^\d+\.\d{3}$/);

const sourceValuesSchema = z.object({
  aay: quantitySchema,
  phh: quantitySchema,
  tideOver: quantitySchema,
  total: quantitySchema,
});

const distributionValuesSchema = z.object({
  aay: quantitySchema,
  phh: quantitySchema,
  total: quantitySchema,
});

const annualSummaryRowSchema = z.object({
  periodLabel: z.enum(["2023-24", "2024-25", "2025-26", "2026-27"]),
  allocationRice: z.string().regex(/^\d+\.\d{2,3}$/),
  allocationWheat: z.string().regex(/^\d+\.\d{2,3}$/),
  allocationGrandTotal: z.string().regex(/^\d+\.\d{2,3}$/),
  allocationMarker: z.enum(["", "*"]),
  offtakeRice: z.string().regex(/^\d+\.\d{2,3}$/),
  offtakeWheat: z.string().regex(/^\d+\.\d{2,3}$/),
  offtakeGrandTotal: z.string().regex(/^\d+\.\d{2,3}$/),
  offtakeMarker: z.enum(["", "**"]),
});

const rowSchema = z.object({
  sourceRowNumber: z.string(),
  stateLabel: z.string().min(1),
  stateCode: z.null(),
  allocation: sourceValuesSchema,
  offtake: sourceValuesSchema,
  distribution: distributionValuesSchema,
});

const datasetSchema = z.object({
  source: z.object({
    title: z.literal("Foodgrains Bulletin for May 2026"),
    edition: z.literal("May 2026"),
    url: z.url(),
    sha256: z.literal(expectedSha256),
    retrievedOn: z.string().date(),
    publicationDate: z.null(),
    pdfModifiedDate: z.string().min(1),
    printedPage: z.literal(15),
    pdfPage: z.literal(18),
    unit: z.literal("thousand tons"),
    tablePeriodLabel: z.string().min(1),
    contentsPeriodLabel: z.literal("2025-26"),
    periodStatus: z.literal("conflicting"),
    distributionDefinitionStatus: z.literal("unresolved"),
    reuseStatus: z.literal("unverified"),
    datasetStatus: z.literal("local review only; not for redistribution"),
    stateRowsInSource: z.literal(36),
    extractedStateRows: z.literal(36),
  }),
  rows: z.array(rowSchema).length(36),
  reportedTotals: z.object({
    allocation: sourceValuesSchema,
    offtake: sourceValuesSchema,
    distribution: distributionValuesSchema,
  }),
  reportedAnnualSummary: z.object({
    title: z.string(),
    printedPage: z.literal(14),
    pdfPage: z.literal(17),
    unit: z.literal("lakh tons"),
    scope: z.string(),
    periodStatus: z.literal("conflicting"),
    rows: z.array(annualSummaryRowSchema).length(4),
    offtakeFootnote: z.string().min(1),
    qualityChecks: z.object({
      titleFound: z.literal(true),
      unitFound: z.literal(true),
      expectedPeriodCount: z.literal(4),
      extractedPeriodCount: z.literal(4),
      periodLabelsVerified: z.literal(true),
      periodLabelOrderingVisuallyReviewed: z.literal(true),
      numericFieldsPerMeasureRow: z.literal(25),
      manualReviewRequired: z.literal(true),
      numericValuesIndependentlyRekeyed: z.literal(false),
    }),
  }),
  qualityChecks: z.object({
    titleFound: z.literal(true),
    unitFound: z.literal(true),
    expectedRowCount: z.literal(36),
    extractedRowCount: z.literal(36),
    rowNumbersConsecutive: z.literal(true),
    sourceLabelOrderVerified: z.literal(true),
    numericFieldsPerStateRow: z.literal(11),
    printedTotalFields: z.literal(11),
    arithmeticDifferencesAreNotInterpreted: z.literal(true),
    layoutVisuallyReviewed: z.literal(true),
    numericValuesIndependentlyRekeyed: z.literal(false),
    manualReviewRequired: z.literal(true),
  }).passthrough(),
});

export type LocalReviewDataset = z.infer<typeof datasetSchema>;

export function parseLocalReviewDataset(contents: string): LocalReviewDataset {
  const dataset = datasetSchema.parse(JSON.parse(contents));
  const expectedRowNumbers = Array.from({ length: 36 }, (_, index) => String(index + 1));
  if (dataset.rows.some((row, index) => row.sourceRowNumber !== expectedRowNumbers[index])) {
    throw new Error("Local-review data row numbering does not match the reviewed source table.");
  }
  const expectedPeriods = ["2023-24", "2024-25", "2025-26", "2026-27"];
  if (dataset.reportedAnnualSummary.rows.some(
    (row, index) => row.periodLabel !== expectedPeriods[index],
  )) {
    throw new Error("Local-review historical periods do not match the reviewed source table.");
  }
  return dataset;
}

export async function getLocalReviewDataset(
  dataDir = path.join(process.cwd(), "data"),
): Promise<LocalReviewDataset> {
  const filePath = path.join(
    dataDir,
    "staging",
    `may-2026-source-tables-${expectedSha256.slice(0, 12)}.json`,
  );
  let contents: string;
  try {
    contents = await readFile(filePath, "utf8");
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      throw new DataSourceNotReadyError(
        "Local-review data is missing. Run the May 2026 extraction command first.",
        { cause: error },
      );
    }
    throw error;
  }

  return parseLocalReviewDataset(contents);
}
