import path from "node:path";
import { describe, expect, it } from "vitest";
import { DataSourceNotReadyError } from "@/lib/data-errors";
import {
  getLocalReviewDataset,
  parseLocalReviewDataset,
} from "@/lib/local-review-data";

const zeroQuantities = () => ({
  aay: "0.000",
  phh: "0.000",
  tideOver: "0.000",
  total: "0.000",
});

const zeroDistribution = () => ({
  aay: "0.000",
  phh: "0.000",
  total: "0.000",
});

function syntheticDataset() {
  return {
    source: {
      title: "Foodgrains Bulletin for May 2026",
      edition: "May 2026",
      url: "https://example.gov.in/bulletin.pdf",
      sha256: "78d1826eb3443bfaf908f91b56f028ed3c6cef92abbf19761748c698086a4409",
      retrievedOn: "2026-12-15",
      publicationDate: null,
      pdfModifiedDate: "2026-06-10",
      printedPage: 15,
      pdfPage: 18,
      unit: "thousand tons",
      tablePeriodLabel: "for the month of May, 2026",
      contentsPeriodLabel: "2025-26",
      periodStatus: "conflicting",
      distributionDefinitionStatus: "unresolved",
      reuseStatus: "unverified",
      datasetStatus: "local review only; not for redistribution",
      stateRowsInSource: 36,
      extractedStateRows: 36,
    },
    rows: Array.from({ length: 36 }, (_, index) => ({
      sourceRowNumber: String(index + 1),
      stateLabel: `Synthetic State ${index + 1}`,
      stateCode: null,
      allocation: zeroQuantities(),
      offtake: zeroQuantities(),
      distribution: zeroDistribution(),
    })),
    reportedTotals: {
      allocation: zeroQuantities(),
      offtake: zeroQuantities(),
      distribution: zeroDistribution(),
    },
    reportedAnnualSummary: {
      title: "Synthetic annual summary",
      printedPage: 14,
      pdfPage: 17,
      unit: "lakh tons",
      scope: "Synthetic",
      periodStatus: "conflicting",
      rows: ["2023-24", "2024-25", "2025-26", "2026-27"].map((periodLabel) => ({
        periodLabel,
        allocationRice: "1.00",
        allocationWheat: "1.00",
        allocationGrandTotal: "1.00",
        allocationMarker: "",
        offtakeRice: "1.00",
        offtakeWheat: "1.00",
        offtakeGrandTotal: "1.00",
        offtakeMarker: "",
      })),
      offtakeFootnote: "Synthetic footnote",
      qualityChecks: {
        titleFound: true,
        unitFound: true,
        expectedPeriodCount: 4,
        extractedPeriodCount: 4,
        periodLabelsVerified: true,
        periodLabelOrderingVisuallyReviewed: true,
        numericFieldsPerMeasureRow: 25,
        manualReviewRequired: true,
        numericValuesIndependentlyRekeyed: false,
      },
    },
    qualityChecks: {
      titleFound: true,
      unitFound: true,
      expectedRowCount: 36,
      extractedRowCount: 36,
      rowNumbersConsecutive: true,
      sourceLabelOrderVerified: true,
      numericFieldsPerStateRow: 11,
      printedTotalFields: 11,
      arithmeticDifferencesAreNotInterpreted: true,
      layoutVisuallyReviewed: true,
      numericValuesIndependentlyRekeyed: false,
      manualReviewRequired: true,
    },
  };
}

describe("local-review dataset validation", () => {
  it("accepts the reviewed 36-row layout without reading local files", () => {
    const dataset = parseLocalReviewDataset(JSON.stringify(syntheticDataset()));
    expect(dataset.rows).toHaveLength(36);
    expect(dataset.rows[0]?.sourceRowNumber).toBe("1");
    expect(dataset.reportedAnnualSummary.rows[3]?.periodLabel).toBe("2026-27");
    expect(dataset.source.periodStatus).toBe("conflicting");
    expect(dataset.source.distributionDefinitionStatus).toBe("unresolved");
  });

  it("rejects source row numbering that does not match the reviewed table", () => {
    const dataset = syntheticDataset();
    dataset.rows[0]!.sourceRowNumber = "99";
    expect(() => parseLocalReviewDataset(JSON.stringify(dataset))).toThrow(
      "Local-review data row numbering does not match the reviewed source table.",
    );
  });

  it("rejects annual summary periods that are out of reviewed order", () => {
    const dataset = syntheticDataset();
    dataset.reportedAnnualSummary.rows[0]!.periodLabel = "2024-25";
    expect(() => parseLocalReviewDataset(JSON.stringify(dataset))).toThrow(
      "Local-review historical periods do not match the reviewed source table.",
    );
  });

  it("reports missing staging data instead of silently using an empty dataset", async () => {
    const missingDir = path.join(
      process.cwd(),
      "data",
      "__missing-local-review__",
    );
    await expect(getLocalReviewDataset(missingDir)).rejects.toBeInstanceOf(
      DataSourceNotReadyError,
    );
  });
});
