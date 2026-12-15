import { z } from "zod";
import demoSource from "@/data/demo-source.json";
import { observationSchema, type Observation, type SourceTableRow } from "@/lib/types";

const sourceValuesSchema = z.object({
  aay: z.string(),
  phh: z.string(),
  tideOver: z.string(),
  total: z.string(),
});

const distributionValuesSchema = z.object({
  aay: z.string(),
  phh: z.string(),
  total: z.string(),
});

const sourceRowSchema = z.object({
  sourceRowNumber: z.string(),
  stateLabel: z.string(),
  stateCode: z.string().nullable(),
  allocation: sourceValuesSchema,
  offtake: sourceValuesSchema,
  distribution: distributionValuesSchema,
});

const demoDatasetSchema = z.object({
  source: z.object({
    title: z.string(),
    edition: z.literal("May 2026"),
    url: z.url(),
    sha256: z.string().regex(/^[0-9a-f]{64}$/),
    retrievedOn: z.string(),
    pdfModifiedDate: z.string(),
    printedPage: z.number().int(),
    pdfPage: z.number().int(),
    unit: z.literal("thousand tons"),
    tablePeriodLabel: z.string(),
    contentsPeriodLabel: z.string(),
    periodStatus: z.literal("conflicting"),
    distributionDefinitionStatus: z.literal("unresolved"),
    reuseStatus: z.literal("unverified"),
    stateRowsInSource: z.number().int().positive(),
    extractedStateRows: z.number().int().positive(),
  }),
  rows: z.array(sourceRowSchema).min(1),
});

export const demoDataset = demoDatasetSchema.parse(demoSource);

const measureCategories = {
  allocation: ["AAY", "PHH", "TIDE_OVER", "TOTAL"] as const,
  offtake: ["AAY", "PHH", "TIDE_OVER", "TOTAL"] as const,
  distribution: ["AAY", "PHH", "TOTAL"] as const,
};

function getCategoryValue(
  row: z.infer<typeof sourceRowSchema>,
  measure: keyof typeof measureCategories,
  category: (typeof measureCategories)[keyof typeof measureCategories][number],
): string {
  if (category === "AAY") return row[measure].aay;
  if (category === "PHH") return row[measure].phh;
  if (category === "TOTAL") return row[measure].total;
  if (measure === "distribution") {
    throw new Error("Distribution has no Tide Over column in this source table.");
  }
  return row[measure].tideOver;
}

export function getDemoObservations(): Observation[] {
  const observations = demoDataset.rows.flatMap((row) =>
    (["allocation", "offtake", "distribution"] as const).flatMap((measure) =>
      measureCategories[measure].map((category) =>
        observationSchema.parse({
          id: `${demoDataset.source.edition}:${row.sourceRowNumber}:${measure}:${category}`,
          stateLabel: row.stateLabel,
          normalizedStateKey: row.stateLabel.toLocaleLowerCase().replace(/[^a-z0-9]+/g, " ").trim(),
          stateCode: row.stateCode,
          scheme: "NFSA",
          beneficiaryCategory: category,
          measure,
          originalQuantity: getCategoryValue(row, measure, category),
          originalUnit: demoDataset.source.unit,
          normalizedQuantity: null,
          normalizedUnit: null,
          reportingPeriodLabel: demoDataset.source.tablePeriodLabel,
          windowType: "month",
          materialIssueCount: 0,
          reportingPeriodStatus: demoDataset.source.periodStatus,
          measureDefinitionStatus: measure === "distribution" ? "unresolved" : "source-defined",
          revisionStatus: "unknown",
          sourceEdition: demoDataset.source.edition,
          sourceUrl: demoDataset.source.url,
          printedPage: demoDataset.source.printedPage,
          pdfPage: demoDataset.source.pdfPage,
          sourceRowNumber: row.sourceRowNumber,
          validationStatus: "demo-only",
        }),
      ),
    ),
  );

  return observations;
}

export function observationsToRows(observations: Observation[]): SourceTableRow[] {
  const rows = new Map<string, SourceTableRow>();

  for (const observation of observations) {
    const key = `${observation.sourceEdition}:${observation.sourceRowNumber}`;
    const row = rows.get(key) ?? {
      stateLabel: observation.stateLabel,
      stateCode: observation.stateCode,
      sourceRowNumber: observation.sourceRowNumber,
      allocation: { aay: null, phh: null, tideOver: null, total: null },
      offtake: { aay: null, phh: null, tideOver: null, total: null },
      distribution: { aay: null, phh: null, total: null },
    };
    if (observation.measure === "distribution") {
      if (observation.beneficiaryCategory === "AAY") {
        row.distribution.aay = observation.originalQuantity;
      } else if (observation.beneficiaryCategory === "PHH") {
        row.distribution.phh = observation.originalQuantity;
      } else if (observation.beneficiaryCategory === "TOTAL") {
        row.distribution.total = observation.originalQuantity;
      }
    } else if (observation.beneficiaryCategory === "AAY") {
      row[observation.measure].aay = observation.originalQuantity;
    } else if (observation.beneficiaryCategory === "PHH") {
      row[observation.measure].phh = observation.originalQuantity;
    } else if (observation.beneficiaryCategory === "TIDE_OVER") {
      row[observation.measure].tideOver = observation.originalQuantity;
    } else if (observation.beneficiaryCategory === "TOTAL") {
      row[observation.measure].total = observation.originalQuantity;
    }
    rows.set(key, row);
  }

  return [...rows.values()].sort(
    (left, right) => Number(left.sourceRowNumber) - Number(right.sourceRowNumber),
  );
}
