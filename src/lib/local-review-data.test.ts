import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { getLocalReviewDataset } from "@/lib/local-review-data";

const stagedPath = path.join(
  process.cwd(),
  "data",
  "staging",
  "may-2026-source-tables-78d1826eb344.json",
);

describe("May 2026 local-review dataset", () => {
  it.skipIf(!existsSync(stagedPath))(
    "loads only the reviewed 36-row extraction with unresolved source flags",
    async () => {
      const dataset = await getLocalReviewDataset();
      expect(dataset.rows).toHaveLength(36);
      expect(dataset.source.sha256).toBe(
        "78d1826eb3443bfaf908f91b56f028ed3c6cef92abbf19761748c698086a4409",
      );
      expect(dataset.source.periodStatus).toBe("conflicting");
      expect(dataset.source.distributionDefinitionStatus).toBe("unresolved");
      expect(dataset.source.reuseStatus).toBe("unverified");
      expect(dataset.qualityChecks.manualReviewRequired).toBe(true);
      expect(dataset.qualityChecks.numericValuesIndependentlyRekeyed).toBe(false);
      expect(dataset.reportedAnnualSummary.rows).toHaveLength(4);
      expect(dataset.reportedAnnualSummary.periodStatus).toBe("conflicting");
      expect(dataset.reportedAnnualSummary.rows[0]?.periodLabel).toBe("2023-24");
    },
  );
});
